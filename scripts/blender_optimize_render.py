"""Dựng cảnh (từ prompt, từ kịch bản AI, hoặc mở file có sẵn), tối ưu, render Cycles và xuất .glb.

Chạy ngầm:
  blender --background --factory-startup --python-exit-code 1 \
    --python scripts/blender_optimize_render.py -- \
    --prompt "cốc cà phê gốm đỏ" --output public/renders/coc.png

Dựng theo kịch bản AI: thêm --script-json kich-ban.json --refs-json anh-tham-chieu.json. Khuôn của kịch bản
nằm ở executionPlanSchema trong lib/pipelineSchemas.ts.

Bỏ --background để mở cửa sổ Blender. Cần Blender 4.2 trở lên, đã thử trên 4.5 và 5.2.

Kết quả nằm cạnh nhau, cùng tên: .png (16-bit RGBA), -preview.jpg, .glb, .blend, .json.
Tiến độ in ra stdout, mỗi dòng một JSON: {"stage", "percent", "message", "status", "renderPath", "glbPath", ...}.

Không có --script-json thì prompt được hiểu bằng TỪ KHOÁ (bảng SUBJECTS, COLORS, FINISHES, MOODS bên dưới), không phải AI.
Muốn thêm vật thể: viết một hàm build_... rồi thêm vào SUBJECTS.
"""

import argparse
import json
import math
import os
import random
import re
import sys
import time
import traceback
import unicodedata

import bmesh
import bpy
from mathutils import Euler, Matrix, Vector, noise

PRESETS = {
    "fast": {"resolution": "1080p", "samples": 128},
    "balanced": {"resolution": "2k", "samples": 256},
    "photoreal": {"resolution": "4k", "samples": 512},
}
RESOLUTIONS = {"1080p": (1920, 1080), "2k": (2560, 1440), "4k": (3840, 2160)}
PREVIEW_WIDTH = 1280
IMPORTABLE = (".blend", ".glb", ".gltf", ".fbx", ".obj")

STARTED = time.time()
RENDER_PATH = ""


# --------------------------------------------------------------------------- tiến độ

def report(stage, percent, message, status="running", **extra):
    line = {
        "stage": stage,
        "percent": round(percent),
        "message": message,
        "status": status,
        "renderPath": RENDER_PATH,
        "glbPath": RENDER_PATH[:-4] + ".glb" if RENDER_PATH else "",
        "elapsed": round(time.time() - STARTED, 1),
        **extra,
    }
    # ensure_ascii giữ nguyên tiếng Việt dù console Windows dùng bảng mã nào.
    print(json.dumps(line, ensure_ascii=True), flush=True)


def parse_args():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    p = argparse.ArgumentParser(prog="blender_optimize_render.py")
    p.add_argument("--prompt", default="")
    p.add_argument("--script-json", help="Kịch bản do AI viết (JSON), thay cho dựng cảnh từ prompt")
    p.add_argument("--refs-json", help="Danh sách ảnh tham chiếu (JSON) mà kịch bản nhắc tới")
    p.add_argument("--output", help="Đường dẫn file .png")
    p.add_argument("--output-dir", help="Thư mục kết quả, tên file tự đặt. Dùng thay cho --output")
    p.add_argument("--input", help="File .blend/.glb/.gltf/.fbx/.obj cần tối ưu, thay cho dựng cảnh")
    p.add_argument("--preset", choices=PRESETS, default="fast")
    p.add_argument("--res", "--resolution", dest="resolution", choices=RESOLUTIONS)
    p.add_argument("--samples", type=int)
    p.add_argument("--denoise", action=argparse.BooleanOptionalAction, default=True)
    p.add_argument("--draco", action=argparse.BooleanOptionalAction, default=True)
    p.add_argument("--device", choices=["auto", "optix", "cuda", "hip", "cpu"], default="auto")
    p.add_argument("--hdri", help="Ảnh .hdr/.exr dùng làm ánh sáng môi trường")
    p.add_argument("--max-texture", type=int, default=4096)
    args = p.parse_args(argv)
    if args.output_dir and not args.output:
        args.output = os.path.join(args.output_dir, f"render-{round(time.time() * 1000)}.png")
    if not args.output:
        p.error("cần --output hoặc --output-dir")
    if args.script_json and args.input:
        p.error("chỉ dùng một trong hai: --script-json hoặc --input")
    preset = PRESETS[args.preset]
    args.resolution = args.resolution or preset["resolution"]
    args.samples = max(1, args.samples or preset["samples"])
    return args


# --------------------------------------------------------------------------- vật liệu

def principled(material):
    return next((n for n in material.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None)


def make_material(name, color, *, metallic=0.0, roughness=0.5, transmission=0.0, coat=0.0,
                  emission=0.0, ior=1.5, bump=0.0, bump_scale=40.0, variation=0.0, stretch=None):
    """Principled BSDF, thêm hạt nổi và loang màu nhẹ để bề mặt không phẳng như nhựa."""
    mat = bpy.data.materials.new(name)
    if mat.node_tree is None:
        mat.use_nodes = True
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    bsdf = principled(mat)
    rgba = (*color, 1.0)
    for socket, value in {
        "Base Color": rgba, "Metallic": metallic, "Roughness": roughness, "IOR": ior,
        "Transmission Weight": transmission, "Coat Weight": coat, "Coat Roughness": 0.05,
        "Emission Color": rgba, "Emission Strength": emission,
    }.items():
        bsdf.inputs[socket].default_value = value

    if bump or variation:
        coords = nodes.new("ShaderNodeTexCoord")
        mapping = nodes.new("ShaderNodeMapping")
        mapping.inputs["Scale"].default_value = stretch or (1, 1, 1)
        tex = nodes.new("ShaderNodeTexNoise")
        tex.inputs["Scale"].default_value = bump_scale
        tex.inputs["Detail"].default_value = 8
        links.new(coords.outputs["Object"], mapping.inputs["Vector"])
        links.new(mapping.outputs["Vector"], tex.inputs["Vector"])
        factor = tex.outputs[0]
        if bump:
            node = nodes.new("ShaderNodeBump")
            node.inputs["Strength"].default_value = bump
            node.inputs["Distance"].default_value = 0.02
            links.new(factor, node.inputs["Height"])
            links.new(node.outputs["Normal"], bsdf.inputs["Normal"])
        if variation:
            ramp = nodes.new("ShaderNodeValToRGB")
            ramp.color_ramp.elements[0].position = 0.3
            ramp.color_ramp.elements[1].position = 0.7
            ramp.color_ramp.elements[0].color = (*[c * (1 - variation) for c in color], 1)
            ramp.color_ramp.elements[1].color = (*[min(1, c * (1 + variation * 0.6)) for c in color], 1)
            links.new(factor, ramp.inputs["Fac"])
            links.new(ramp.outputs["Color"], bsdf.inputs["Base Color"])
    return mat


def srgb(hex_color):
    """Mã màu web sang giá trị tuyến tính mà Blender dùng."""
    channels = [int(hex_color[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    return tuple(c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4 for c in channels)


# --------------------------------------------------------------------------- hiểu prompt

COLORS = {
    "#C81E1E": ["đỏ", "red"],
    "#F2640C": ["cam", "orange"],
    "#EDB70F": ["vàng", "yellow"],
    "#2F7D3B": ["xanh lá", "green"],
    "#1F5FBF": ["xanh dương", "xanh da trời", "xanh", "blue"],
    "#6D3FC0": ["tím", "purple", "violet"],
    "#E0729C": ["hồng", "pink"],
    "#EFEBE4": ["trắng", "white"],
    "#17171A": ["đen", "black"],
}
FINISHES = {
    "gold": ["vàng kim", "mạ vàng", "gold", "golden"],
    "metal": ["kim loại", "thép", "bạc", "inox", "metal", "steel", "chrome", "silver"],
    "glass": ["thuỷ tinh", "thủy tinh", "kính", "trong suốt", "glass", "transparent"],
    "wood": ["bằng gỗ", "gỗ", "wood", "wooden"],
    "ceramic": ["gốm", "sứ", "ceramic", "porcelain"],
}
MOODS = {
    "sunset": ["hoàng hôn", "chiều tà", "bình minh", "sunset", "sunrise", "golden hour"],
    "night": ["ban đêm", "đêm", "night"],
    "day": ["ngoài trời", "ban ngày", "nắng", "outdoor", "daylight", "sunny"],
    "studio": ["studio", "phòng chụp", "nền trơn"],
}


def strip_accents(text):
    text = text.replace("đ", "d").replace("Đ", "D")
    return "".join(c for c in unicodedata.normalize("NFD", text) if not unicodedata.combining(c))


# Từ tiếng Việt viết không dấu, đừng nhầm với tiếng Anh.
VIETNAMESE_ASCII = {"cam", "xanh", "inox"}


def find_keywords(text, table):
    """Tìm từ khoá trong prompt. Trả về ([(vị trí, khoá, là tiếng Anh)], phần chữ còn lại).

    Cụm dài được xét trước, nên "xanh lá" thắng "xanh". Chữ đã dùng bị xoá khỏi phần còn lại.
    """
    typed_without_accents = text.replace("\0", "").isascii()
    words = []
    for key, options in table.items():
        for word in options:
            words.append((word, key, word.isascii() and word not in VIETNAMESE_ASCII))
            plain = strip_accents(word)
            # Gõ không dấu: bỏ qua từ quá ngắn vì dễ nhầm ("đỏ" thành "do", "gỗ" thành "go").
            if typed_without_accents and plain != word and len(plain) > 2:
                words.append((plain, key, False))
    found = []
    for word, key, english in sorted(words, key=lambda w: -len(w[0])):
        for match in list(re.finditer(rf"(?<!\w){re.escape(word)}(?!\w)", text)):
            text = text[:match.start()] + "\0" * len(word) + text[match.end():]
            found.append((match.start(), key, english))
    return sorted(found), text


def attach(details, subjects):
    """Gắn mỗi màu/chất liệu vào vật thể nó mô tả: {số thứ tự vật thể: khoá}.

    Tiếng Việt đặt tính từ sau danh từ ("nhà đỏ"), tiếng Anh đặt trước ("red house").
    """
    result = {}
    for position, key, english in details:
        before = [i for i, (at, *_) in enumerate(subjects) if at < position]
        after = [i for i, (at, *_) in enumerate(subjects) if at > position]
        choices = (after[:1] or before[-1:]) if english else (before[-1:] or after[:1])
        result.setdefault(choices[0] if choices else 0, key)
    return result


def main_material(color, finish, default_finish="ceramic"):
    finish = finish or default_finish
    if finish == "gold":
        return make_material("Vang kim", srgb("#F4C04E"), metallic=1, roughness=0.18, bump=0.03, bump_scale=90)
    if finish == "metal":
        return make_material("Kim loai", color or srgb("#C9CDD2"), metallic=1, roughness=0.24, bump=0.04, bump_scale=120)
    if finish == "glass":
        return make_material("Thuy tinh", color or (0.96, 0.99, 0.98), transmission=1, roughness=0.0, ior=1.47)
    if finish == "wood":
        return make_material("Go", color or srgb("#9A6236"), roughness=0.5, bump=0.35, bump_scale=6,
                             variation=0.55, stretch=(6, 6, 0.6), coat=0.15)
    if finish == "paint":
        return make_material("Son", color or srgb("#DC2626"), roughness=0.32, coat=0.6, bump=0.05, bump_scale=60)
    return make_material("Gom", color or srgb("#DC2626"), roughness=0.22, coat=0.8, bump=0.06, bump_scale=14, variation=0.08)


# --------------------------------------------------------------------------- dựng hình

def add_object(name, mesh, material, location=(0, 0, 0), rotation=(0, 0, 0)):
    obj = bpy.data.objects.new(name, mesh)
    obj.location = location
    obj.rotation_euler = rotation
    if material:
        mesh.materials.append(material)
    bpy.context.scene.collection.objects.link(obj)
    return obj


def bevel(obj, width, segments=4):
    if width <= 0:
        return obj
    mod = obj.modifiers.new("Bo canh", "BEVEL")
    mod.width = width
    mod.segments = segments
    mod.limit_method = "ANGLE"
    return obj


def from_bmesh(name, build, material, **place):
    bm = bmesh.new()
    build(bm)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    return add_object(name, mesh, material, **place)


def box(name, size, location, material, rotation=(0, 0, 0), round_by=0.02):
    def build(bm):
        bmesh.ops.create_cube(bm, size=1)
        bmesh.ops.scale(bm, vec=size, verts=bm.verts)
    return bevel(from_bmesh(name, build, material, location=location, rotation=rotation), round_by)


def ball(name, radius, location, material, scale=(1, 1, 1)):
    def build(bm):
        bmesh.ops.create_uvsphere(bm, u_segments=96, v_segments=48, radius=radius)
        bmesh.ops.scale(bm, vec=scale, verts=bm.verts)
    return from_bmesh(name, build, material, location=location)


def cylinder(name, radius, height, location, material, rotation=(0, 0, 0), top=None, round_by=0.015, sides=96):
    def build(bm):
        bmesh.ops.create_cone(bm, cap_ends=True, segments=sides, radius1=radius,
                              radius2=radius if top is None else top, depth=height)
    return bevel(from_bmesh(name, build, material, location=location, rotation=rotation), round_by)


def lathe(name, profile, material, location=(0, 0, 0), segments=128):
    """Xoay biên dạng [(bán kính, cao)] quanh trục Z. Điểm có bán kính 0 đóng kín đầu."""
    def build(bm):
        rings = []
        for r, z in profile:
            if r < 1e-6:
                rings.append([bm.verts.new((0, 0, z))])
            else:
                rings.append([bm.verts.new((r * math.cos(a), r * math.sin(a), z))
                              for a in (i * math.tau / segments for i in range(segments))])
        for low, high in zip(rings, rings[1:]):
            for i in range(segments):
                j = (i + 1) % segments
                corners = [low[i % len(low)], low[j % len(low)], high[j % len(high)], high[i % len(high)]]
                bm.faces.new(list(dict.fromkeys(corners)))
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return from_bmesh(name, build, material, location=location)


def tube(name, points, radius, material, location=(0, 0, 0), straight=False):
    curve = bpy.data.curves.new(name, "CURVE")
    curve.dimensions = "3D"
    curve.bevel_depth = radius
    curve.bevel_resolution = 10
    curve.resolution_u = 1 if straight else 24
    curve.use_fill_caps = True
    spline = curve.splines.new("BEZIER")
    spline.bezier_points.add(len(points) - 1)
    for bp, co in zip(spline.bezier_points, points):
        bp.co = co
        bp.handle_left_type = bp.handle_right_type = "VECTOR" if straight else "AUTO"
    curve_obj = bpy.data.objects.new(name, curve)
    mesh = bpy.data.meshes.new_from_object(curve_obj)
    bpy.data.objects.remove(curve_obj)
    mesh.materials.clear()
    return add_object(name, mesh, material, location=location)


def smooth_profile(points, steps=8):
    """Làm mượt biên dạng bằng Catmull-Rom, giữ nguyên các điểm gốc."""
    pts = [Vector(p) for p in points]
    out = []
    for i in range(len(pts) - 1):
        a, b, c, d = pts[max(0, i - 1)], pts[i], pts[i + 1], pts[min(len(pts) - 1, i + 2)]
        for s in range(steps):
            t = s / steps
            p = 0.5 * ((2 * b) + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3)
            out.append((max(0, p.x), p.y))
    out.append(tuple(points[-1]))
    return out


def build_cup(color, finish, at):
    x, y = at
    mat = main_material(color, finish)
    coffee = make_material("Ca phe", srgb("#2B1409"), roughness=0.06, coat=1)
    foam = make_material("Bot sua", srgb("#C98F55"), roughness=0.55, bump=0.4, bump_scale=55, variation=0.3)
    outer = smooth_profile([(0.30, 0.10), (0.40, 0.14), (0.50, 0.35), (0.54, 0.65), (0.56, 0.95)])
    inner = smooth_profile([(0.51, 0.95), (0.49, 0.65), (0.45, 0.37), (0.33, 0.20)])
    lathe("Coc", [(0, 0.12), (0.26, 0.12), (0.27, 0.08), (0.30, 0.08), *outer, (0.55, 0.972), (0.535, 0.98),
                  (0.52, 0.972), *inner, (0, 0.18)], mat, (x, y, 0))
    tube("Quai", [(0.52, 0, 0.78), (0.76, 0, 0.80), (0.84, 0, 0.58), (0.72, 0, 0.36), (0.475, 0, 0.32)], 0.05, mat, (x, y, 0))
    lathe("Mat ca phe", [(0, 0.86), (0.503, 0.86)], coffee, (x, y, 0))
    lathe("Lop bot", [(0, 0.872), (0.33, 0.870), (0.36, 0.861)], foam, (x, y, 0))
    plate = smooth_profile([(0.45, 0.035), (0.72, 0.07), (0.95, 0.14)])
    lathe("Dia lot", [(0, 0.0), (0.42, 0.0), (0.45, 0.01), (0.74, 0.04), (0.96, 0.115), (0.975, 0.13),
                      *reversed(plate), (0.40, 0.055), (0, 0.055)], mat, (x, y, 0))
    return "studio"


def build_bottle(color, finish, at):
    x, y = at
    glass = main_material(None, "glass") if finish in (None, "glass") else main_material(color, finish)
    liquid = make_material("Nuoc hoa", color or srgb("#F2640C"), transmission=1, roughness=0, ior=1.36)
    cap = main_material(None, "gold")
    body = smooth_profile([(0.50, 0.04), (0.56, 0.12), (0.57, 0.6), (0.55, 1.0), (0.38, 1.24), (0.19, 1.34)])
    hollow = smooth_profile([(0.14, 1.34), (0.33, 1.19), (0.48, 0.97), (0.50, 0.6), (0.49, 0.18), (0.42, 0.13)])
    lathe("Chai", [(0, 0), (0.46, 0), *body, (0.18, 1.48), (0.13, 1.48), *hollow, (0, 0.13)], glass, (x, y, 0))
    if finish in (None, "glass"):
        # Chất lỏng lùi vào một chút so với thành trong để không có hai mặt trùng nhau.
        lathe("Chat long", [(0, 0.137), (0.41, 0.137), (0.483, 0.19), (0.493, 0.6), (0.482, 0.88), (0, 0.88)],
              liquid, (x, y, 0))
    cylinder("Co chai", 0.21, 0.08, (x, y, 1.5), cap)
    cylinder("Nap", 0.25, 0.42, (x, y, 1.76), cap, round_by=0.04)
    return "studio"


def build_house(color, finish, at):
    x, y = at
    roof = main_material(color, finish, "paint")
    wall = make_material("Tuong", srgb("#F1E4CF"), roughness=0.85, bump=0.35, bump_scale=30, variation=0.12)
    wood = main_material(None, "wood")
    stone = make_material("Da", srgb("#8D867C"), roughness=0.9, bump=0.8, bump_scale=9, variation=0.4)
    glow = make_material("Den cua so", srgb("#FFB35C"), emission=4.0)

    box("Mong", (2.7, 2.1, 0.24), (x, y, 0.12), stone, round_by=0.05)

    def gable(bm):
        w, d, h, peak = 1.2, 0.9, 1.5, 2.45
        front = [bm.verts.new((px, -d, pz)) for px, pz in ((-w, 0), (w, 0), (w, h), (0, peak), (-w, h))]
        back = [bm.verts.new((v.co.x, d, v.co.z)) for v in front]
        bm.faces.new(front)
        bm.faces.new(reversed(back))
        for i in range(5):
            j = (i + 1) % 5
            bm.faces.new((front[j], front[i], back[i], back[j]))
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bevel(from_bmesh("Than nha", gable, wall, location=(x, y, 0.24)), 0.02)

    # Mái lợp từng hàng ngói chồng lên nhau.
    pitch = math.atan2(0.95, 1.2)
    rows = 9
    for side in (-1, 1):
        for row in range(rows):
            t = (row + 0.5) / rows
            px, pz = side * 1.42 * (1 - t), 2.72 - 1.42 * (1 - t) * math.tan(pitch)
            box("Ngoi", (0.27, 2.2, 0.05), (x + px, y, 0.045 + pz + 0.02), roof, (0, side * (pitch - 0.08), 0), 0.012)
    box("Noc mai", (0.2, 2.26, 0.09), (x, y, 2.80), roof, round_by=0.03)

    box("Ong khoi", (0.3, 0.3, 1.0), (x + 0.68, y + 0.35, 2.65), stone, round_by=0.02)
    box("Mieng ong khoi", (0.38, 0.38, 0.1), (x + 0.68, y + 0.35, 3.17), stone, round_by=0.02)
    box("Cua", (0.5, 0.06, 0.95), (x - 0.45, y - 0.92, 0.72), wood)
    for dx in (-0.29, 0.29):
        box("Khung cua", (0.07, 0.1, 1.05), (x - 0.45 + dx, y - 0.93, 0.76), wood)
    box("Khung cua tren", (0.72, 0.1, 0.08), (x - 0.45, y - 0.93, 1.27), wood)
    ball("Tay nam", 0.03, (x - 0.28, y - 0.97, 0.7), main_material(None, "gold"))
    box("Bac them", (0.8, 0.35, 0.14), (x - 0.45, y - 1.18, 0.07), stone, round_by=0.03)

    def window(px, py, pz, turn):
        rot = Matrix.Rotation(turn, 4, "Z")
        def part(name, size, off, mat):
            p = rot @ Vector(off)
            box(name, size, (px + p.x, py + p.y, pz + p.z), mat, (0, 0, turn), 0.008)
        part("Kinh sang", (0.56, 0.03, 0.56), (0, -0.01, 0), glow)
        for off, size in (((0, -0.03, 0.3), (0.7, 0.08, 0.07)), ((0, -0.05, -0.31), (0.76, 0.14, 0.07)),
                          ((-0.31, -0.03, 0), (0.07, 0.08, 0.6)), ((0.31, -0.03, 0), (0.07, 0.08, 0.6)),
                          ((0, -0.03, 0), (0.04, 0.05, 0.56)), ((0, -0.03, 0), (0.56, 0.05, 0.04))):
            part("Khung", size, off, wood)
    window(x + 0.5, y - 0.9, 1.05, 0)
    window(x + 1.2, y, 1.05, math.pi / 2)
    window(x, y - 0.9, 1.98, 0)
    return "day"


def build_tree(color, finish, at):
    x, y = at
    rng = random.Random(7)
    bark = make_material("Vo cay", srgb("#5C4030"), roughness=0.95, bump=1.0, bump_scale=7, variation=0.45, stretch=(4, 4, 0.7))
    leaf_color = color or srgb("#4C7A2E")
    leaves = [make_material(f"La {i}", tuple(c * k for c in leaf_color), roughness=0.6, variation=0.3, bump_scale=5)
              for i, k in enumerate((0.75, 1.0, 1.3))]
    trunk = smooth_profile([(0.34, 0), (0.2, 0.25), (0.15, 0.9), (0.12, 1.6), (0.05, 2.3)])
    lathe("Than cay", [(0, 0), *trunk, (0, 2.3)], bark, (x, y, 0), segments=32)
    for i in range(6):
        a = i * 2.4
        z = 1.15 + i * 0.13
        tip = Vector((math.cos(a) * 0.65, math.sin(a) * 0.65, z + 0.55))
        tube("Canh", [(0, 0, z), tuple(tip * 0.5 + Vector((0, 0, z * 0.5 - 0.02))), tuple(tip)], 0.04, bark, (x, y, 0))

    # Hàng nghìn lá nhỏ rải trên các cụm cầu, gộp vào ba mesh để nhẹ.
    clumps = [Vector((0, 0, 2.5))] + [
        Vector((math.cos(i * 2.4) * 0.62, math.sin(i * 2.4) * 0.62, 1.85 + (i % 4) * 0.24)) for i in range(9)
    ]
    for layer, mat in enumerate(leaves):
        def build(bm):
            for center in clumps:
                for _ in range(520):
                    direction = Vector((rng.gauss(0, 1), rng.gauss(0, 1), rng.gauss(0, 1))).normalized()
                    pos = center + direction * 0.52 * rng.uniform(0.6, 1.0) ** 0.5
                    size = rng.uniform(0.045, 0.085)
                    normal = (direction + Vector((rng.gauss(0, .5), rng.gauss(0, .5), rng.gauss(0.3, .5)))).normalized()
                    side = normal.orthogonal().normalized()
                    side.rotate(Matrix.Rotation(rng.uniform(0, math.tau), 3, normal))
                    up = normal.cross(side)
                    bm.faces.new([bm.verts.new(pos + side * u * size + up * v * size)
                                  for u, v in ((-1.2, 0), (-0.2, -0.5), (1.2, 0), (-0.2, 0.5))])
        from_bmesh("Tan la", build, mat, location=(x, y, 0))
    return "day"


def build_robot(color, finish, at):
    x, y = at
    shell = main_material(color, finish, "paint")
    dark = make_material("Khop toi", srgb("#24262B"), metallic=0.6, roughness=0.4, bump=0.05)
    steel = main_material(None, "metal")
    screen = make_material("Mat kinh", srgb("#0A0C10"), roughness=0.05, coat=1)
    eye = make_material("Mat sang", srgb("#FFB347"), emission=3.5)

    box("Than", (0.95, 0.68, 0.95), (x, y, 1.12), shell, round_by=0.16)
    box("Bang nguc", (0.52, 0.06, 0.32), (x, y - 0.34, 1.2), screen, round_by=0.025)
    for i in range(3):
        cylinder("Den nguc", 0.035, 0.03, (x - 0.14 + i * 0.14, y - 0.375, 1.2), eye, (math.pi / 2, 0, 0), round_by=0.005)
    cylinder("Co", 0.16, 0.18, (x, y, 1.67), dark)
    box("Dau", (0.92, 0.72, 0.68), (x, y, 2.08), shell, round_by=0.2)
    box("Mat na", (0.72, 0.1, 0.4), (x, y - 0.34, 2.08), screen, round_by=0.045)
    for side in (-1, 1):
        ball("Mat", 0.075, (x + side * 0.17, y - 0.385, 2.1), eye, (1, 0.35, 1.15))
        cylinder("Tai", 0.14, 0.12, (x + side * 0.5, y, 2.08), steel, (0, math.pi / 2, 0), round_by=0.03)
        ball("Vai", 0.17, (x + side * 0.58, y, 1.42), steel)
        tube("Tay", [(side * 0.6, 0, 1.4), (side * 0.76, -0.04, 1.1), (side * 0.7, -0.22, 0.84)], 0.085, dark, (x, y, 0))
        ball("Ban tay", 0.15, (x + side * 0.69, y - 0.26, 0.77), shell)
        cylinder("Chan", 0.12, 0.42, (x + side * 0.24, y, 0.45), dark)
        box("Ban chan", (0.36, 0.54, 0.24), (x + side * 0.24, y - 0.07, 0.12), shell, round_by=0.09)
    cylinder("Ang ten", 0.02, 0.3, (x, y, 2.55), steel, round_by=0.004)
    ball("Den ang ten", 0.065, (x, y, 2.74), eye)
    return "studio"


def build_crystal(color, finish, at):
    x, y = at
    rng = random.Random(11)
    if finish in (None, "glass"):
        mat = make_material("Pha le", color or srgb("#F7A072"), transmission=1, roughness=0.02, ior=1.62)
    else:
        mat = main_material(color, finish)
    rock = make_material("Da nen", srgb("#4A4541"), roughness=0.9, bump=1, bump_scale=6, variation=0.4)

    def spike(bm, height=1.0, radius=0.2):
        rings = [[bm.verts.new((math.cos(a) * r, math.sin(a) * r, z)) for a in (i * math.tau / 6 for i in range(6))]
                 for r, z in ((radius * 0.8, -0.1), (radius, height * 0.72))]
        tip = bm.verts.new((radius * 0.15, 0, height))
        bm.faces.new(reversed(rings[0]))
        for i in range(6):
            j = (i + 1) % 6
            bm.faces.new((rings[0][i], rings[0][j], rings[1][j], rings[1][i]))
            bm.faces.new((rings[1][i], rings[1][j], tip))

    from_bmesh("Tinh the chinh", lambda bm: spike(bm, 2.1, 0.36), mat, location=(x, y, 0.15), rotation=(0.05, -0.08, 0.3))
    for i in range(9):
        a = i * math.tau / 9 + rng.uniform(-0.2, 0.2)
        r = rng.uniform(0.36, 0.55)
        lean = rng.uniform(0.3, 0.62)
        h, w = rng.uniform(0.6, 1.35), rng.uniform(0.11, 0.21)
        turn = (Matrix.Rotation(a, 4, "Z") @ Matrix.Rotation(lean, 4, "Y")).to_euler()
        from_bmesh("Tinh the", lambda bm: spike(bm, h, w), mat,
                   location=(x + math.cos(a) * r, y + math.sin(a) * r, 0.12), rotation=turn)

    def boulder(bm):
        bmesh.ops.create_icosphere(bm, subdivisions=5, radius=0.95)
        for v in bm.verts:
            v.co *= 1 + 0.22 * noise.noise(v.co * 1.7) + 0.06 * noise.noise(v.co * 6)
            v.co.z *= 0.3
    from_bmesh("Tang da", boulder, rock, location=(x, y, 0.08))
    return "studio"


def build_ball(color, finish, at):
    x, y = at
    mat = main_material(color, finish)
    steel = main_material(None, "metal")
    ball("Qua cau", 0.8, (x, y, 0.98), mat)
    lathe("De", [(0, 0), (0.62, 0), (0.64, 0.02), (0.64, 0.08), (0.6, 0.11), (0.45, 0.15), (0.42, 0.24), (0, 0.24)], steel, (x, y, 0))
    return "studio"


SUBJECTS = {
    "cup": ["cốc", "ly", "tách", "cà phê", "cup", "mug", "coffee"],
    "bottle": ["chai", "lọ", "nước hoa", "bottle", "perfume"],
    "house": ["nhà", "ngôi nhà", "nông trại", "nhà kho", "house", "cabin", "cottage", "barn", "farm"],
    "tree": ["cây", "cái cây", "tree"],
    "robot": ["robot", "rô bốt", "người máy"],
    "crystal": ["pha lê", "tinh thể", "đá quý", "kim cương", "crystal", "gem", "diamond"],
    "ball": ["quả cầu", "quả bóng", "hình cầu", "ball", "sphere"],
}
BUILDERS = {
    "cup": (build_cup, 1.1), "bottle": (build_bottle, 0.7), "house": (build_house, 1.8),
    "tree": (build_tree, 1.3), "robot": (build_robot, 1.0), "crystal": (build_crystal, 1.1), "ball": (build_ball, 0.9),
}


def build_from_prompt(prompt):
    text = unicodedata.normalize("NFC", prompt.lower())
    subjects, text = find_keywords(text, SUBJECTS)
    moods, text = find_keywords(text, MOODS)
    # Chất liệu trước màu, để "vàng kim" không bị hiểu thành màu vàng.
    finishes, text = find_keywords(text, FINISHES)
    colors, _ = find_keywords(text, COLORS)

    # "cốc cà phê" là một vật, không phải hai.
    subjects = [s for i, s in enumerate(subjects) if s[1] not in {t[1] for t in subjects[:i]}][:3]
    color_of, finish_of = attach(colors, subjects), attach(finishes, subjects)
    mood = moods[0][1] if moods else None
    understood = {
        "subjects": [key for _, key, _ in subjects],
        "finish": finishes[0][1] if finishes else None,
        "color": colors[0][1] if colors else None,
        "mood": mood,
        "recognized": bool(subjects),
    }

    for obj in list(bpy.data.objects):
        bpy.data.objects.remove(obj)
    chosen = understood["subjects"] or ["ball"]
    cursor = -sum(BUILDERS[name][1] for name in chosen)
    natural = []
    for i, name in enumerate(chosen):
        build, half = BUILDERS[name]
        color = srgb(color_of[i]) if i in color_of else None
        natural.append(build(color, finish_of.get(i), (cursor + half, 0)))
        cursor += half * 2
    return mood or ("day" if "day" in natural else "studio"), understood


def ground_height(x, y, size):
    """Phẳng quanh vật, gợn đồi ở xa và dốc dần lên để che mép đất ở chân trời."""
    away = max(0, math.hypot(x, y) - size * 0.9)
    hills = noise.noise(Vector((x, y, 0)) * 0.66 / size) * min(away * 0.09, size * 0.35)
    return hills + max(0, away - size * 3) * 0.075


def add_floor(mood, ground=None):
    """`ground` là phần nền trong kịch bản AI. Không có thì chọn nền theo `mood`."""
    lo, hi = scene_bounds(subject_meshes())
    # Cảnh dựng từ từ khoá có kích thước tượng trưng, còn kịch bản AI dùng kích thước thật (cái cốc chỉ 0,1 m).
    size = max((hi - lo).length, 0.001 if ground else 1)
    ground = ground or {}
    kind = ground.get("kind") or ("studio" if mood == "studio" else "grass")
    if kind == "plain":
        mat = make_material("Mat san", hex_color(ground, "color", "#A39C92"), roughness=num(ground, "roughness", 0.8, 0.02, 1),
                            bump=0.25, bump_scale=60 / size, variation=0.15)
        scale_bumps(mat, 60 / size)

        def build(bm):
            bmesh.ops.create_grid(bm, x_segments=1, y_segments=1, size=size * 120)
        floor = from_bmesh("Mat san", build, mat)
    elif kind == "studio":
        mat = make_material("Phong nen", hex_color(ground, "color", "#EFE3D3"), roughness=num(ground, "roughness", 0.75, 0.02, 1))
        # Phông liền: sàn uốn cong thành tường nên không lộ đường chân trời.
        r, back = size * 1.2, size * 2.2
        side = [(-size * 8, 0.0), (back, 0.0)]
        side += [(back + r * math.sin(a), r - r * math.cos(a)) for a in (i / 24 * math.pi / 2 for i in range(1, 25))]
        side.append((back + r, size * 8))

        def build(bm):
            rows = [[bm.verts.new((sx * size * 12, py, pz)) for sx in (-1, 1)] for py, pz in side]
            for a, b in zip(rows, rows[1:]):
                bm.faces.new((a[0], a[1], b[1], b[0]))
        floor = from_bmesh("Phong nen", build, mat)
    else:
        mat = make_material("Mat dat", srgb("#4B5A28"), roughness=0.95, bump=1.0, bump_scale=9, variation=0.5)

        def build(bm):
            bmesh.ops.create_grid(bm, x_segments=160, y_segments=160, size=size * 14)
            for v in bm.verts:
                v.co.z = ground_height(v.co.x, v.co.y, size)
        floor = from_bmesh("Mat dat", build, mat)
        floor.data.shade_smooth()
        add_grass(size)["is_backdrop"] = True
    floor["is_backdrop"] = True


def add_grass(size, blades=90000):
    """Cỏ thật từng ngọn, dày gần vật và thưa dần ra xa, gộp trong một mesh."""
    rng = random.Random(3)
    # Vật nhỏ theo kích thước thật (cái cốc) thì cỏ vẫn phải cao vài phân.
    blade_height = max(size * 0.028, min(0.035, size * 0.2))
    verts, faces, slots = [], [], []
    for _ in range(blades):
        angle, r = rng.uniform(0, math.tau), size * 5 * rng.random() ** 1.1
        x, y = math.cos(angle) * r, math.sin(angle) * r
        if noise.noise(Vector((x, y, 0)) * 1.4 / size * 3) < -0.45:
            continue  # vài khoảng đất trống cho tự nhiên
        z = ground_height(x, y, size)
        turn = rng.uniform(0, math.tau)
        # Ngọn ở xa to hơn chút để vẫn kín mặt đất.
        height = blade_height * rng.uniform(0.5, 1.3) * (1 + r / size * 0.35)
        width = height * 0.09
        dx, dy = math.cos(turn) * width, math.sin(turn) * width
        lean_x, lean_y = rng.gauss(0, 0.3) * height, rng.gauss(0, 0.3) * height
        i = len(verts)
        verts += [(x - dx, y - dy, z), (x + dx, y + dy, z),
                  (x + dx * 0.7 + lean_x * 0.35, y + dy * 0.7 + lean_y * 0.35, z + height * 0.55),
                  (x - dx * 0.7 + lean_x * 0.35, y - dy * 0.7 + lean_y * 0.35, z + height * 0.55),
                  (x + lean_x, y + lean_y, z + height)]
        faces += [(i, i + 1, i + 2, i + 3), (i + 3, i + 2, i + 4)]
        slots += [rng.randrange(3)] * 2
    mesh = bpy.data.meshes.new("Co")
    mesh.from_pydata(verts, [], faces)
    for i, shade in enumerate(("#5F7A2C", "#77903A", "#97A552")):
        mesh.materials.append(make_material(f"Co {i}", srgb(shade), roughness=0.55))
    mesh.polygons.foreach_set("material_index", slots)
    return add_object("Co", mesh, None)


# --------------------------------------------------------------------------- dựng từ kịch bản AI

# Kịch bản do AI viết nên không tin số nào trong đó: thiếu, sai kiểu hay quá lớn đều được ép về khoảng an toàn.
# Script chỉ hiểu các phép dựng có sẵn dưới đây và không bao giờ chạy mã Python lấy từ kịch bản.
MAX_PARTS, MAX_COPIES, MAX_OBJECTS = 150, 128, 1500

PATTERNS = {
    # hạt nổi, số hạt trên mỗi mét, loang màu, kéo giãn theo UV (V là chiều dài của bộ phận)
    "none": (0, 40, 0, None),
    "fine_grain": (0.25, 260, 0.08, None),
    "wood_grain": (0.35, 22, 0.5, (6, 0.35, 1)),
    "stone": (0.7, 16, 0.35, None),
    "brushed": (0.12, 60, 0.05, (30, 0.5, 1)),
    "fabric": (0.6, 520, 0.12, None),
}


def num(data, key, default, lo, hi):
    value = data.get(key) if isinstance(data, dict) else None
    if isinstance(value, bool) or not isinstance(value, (int, float)) or not math.isfinite(value):
        return default
    return min(hi, max(lo, value))


def vec(data, key, limit=1000.0):
    value = data.get(key)
    return Vector([num(value, axis, 0.0, -limit, limit) for axis in "xyz"])


def hex_color(data, key, default):
    value = str(data.get(key, "")).strip()
    if re.fullmatch(r"#?[0-9a-fA-F]{6}", value):
        return srgb("#" + value.lstrip("#"))
    return srgb(default)


def items(data, key):
    value = data.get(key) if isinstance(data, dict) else None
    return [v for v in value if isinstance(v, dict)] if isinstance(value, list) else []


def section(data, key):
    value = data.get(key)
    return value if isinstance(value, dict) else {}


def load_json(path, what):
    try:
        with open(path, encoding="utf-8-sig") as f:
            data = json.load(f)
    except (OSError, ValueError) as error:
        raise RuntimeError(f"Không đọc được {what}: {error}") from error
    if not isinstance(data, dict):
        raise RuntimeError(f"{what} không đúng dạng.")
    return data


def load_plan(path):
    """Nhận file {script, plan} mà web ghi ra, hoặc riêng phần plan."""
    data = load_json(path, "kịch bản")
    plan = data.get("plan", data)
    if not isinstance(plan, dict) or not items(plan, "parts"):
        raise RuntimeError("Kịch bản không có bộ phận nào (parts) để dựng.")
    return plan


def load_references(path):
    """Trả về {mã ảnh: thông tin}. AI gọi ảnh bằng alias (ref_1), người dùng gọi bằng id."""
    refs = {}
    for ref in items(load_json(path, "danh sách ảnh tham chiếu"), "references"):
        for key in (ref.get("alias"), ref.get("id")):
            if key:
                refs[str(key)] = ref
    return refs


def add_textures(mat, specs, refs, roughness, color):
    """Nối ảnh tham chiếu vào Principled BSDF. `specs` chỉ gồm các ảnh có thật trên máy."""
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    bsdf = principled(mat)
    for spec in specs:
        path = refs[str(spec.get("reference_id"))]["path"]
        channel = spec.get("channel")
        strength = num(spec, "strength", 1.0, 0.0, 1.0)
        tile = num(spec, "tile_size", 0.5, 0.001, 100.0)

        # Mỗi kênh một bản ảnh riêng: cùng một file có thể vừa là màu (sRGB) vừa là dữ liệu (Non-Color).
        image = bpy.data.images.load(path, check_existing=False)
        image.colorspace_settings.name = "sRGB" if channel == "base_color" else "Non-Color"
        width, height = image.size
        if not width or not height:
            bpy.data.images.remove(image)
            continue
        coords = nodes.new("ShaderNodeTexCoord")
        mapping = nodes.new("ShaderNodeMapping")
        # UV tính bằng mét, nên chia cho kích thước một ô ảnh. Giữ đúng tỉ lệ ngang dọc của ảnh.
        mapping.inputs["Scale"].default_value = (1 / tile, width / height / tile, 1)
        tex = nodes.new("ShaderNodeTexImage")
        tex.image = image
        links.new(coords.outputs["UV"], mapping.inputs["Vector"])
        links.new(mapping.outputs["Vector"], tex.inputs["Vector"])

        if channel == "base_color":
            if strength > 0.95:
                links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
            else:
                mix = nodes.new("ShaderNodeMix")
                mix.data_type = "RGBA"
                sockets = [s for s in mix.inputs if s.type == "RGBA"]
                sockets[0].default_value = (*color, 1)
                mix.inputs[0].default_value = strength
                links.new(tex.outputs["Color"], sockets[1])
                links.new(next(s for s in mix.outputs if s.type == "RGBA"), bsdf.inputs["Base Color"])
        elif channel == "photo_roughness":
            # Ảnh chụp không phải bản đồ độ nhám: chỉ lấy sáng tối để dao động quanh độ nhám đã chọn.
            spread = nodes.new("ShaderNodeMapRange")
            spread.inputs["To Min"].default_value = min(1, roughness + strength * 0.4)
            spread.inputs["To Max"].default_value = max(0.02, roughness - strength * 0.4)
            links.new(tex.outputs["Color"], spread.inputs["Value"])
            links.new(spread.outputs["Result"], bsdf.inputs["Roughness"])
        elif channel in ("roughness_map", "metallic_map"):
            links.new(tex.outputs["Color"], bsdf.inputs["Roughness" if channel == "roughness_map" else "Metallic"])
        elif channel == "normal_map":
            node = nodes.new("ShaderNodeNormalMap")
            node.inputs["Strength"].default_value = strength
            links.new(tex.outputs["Color"], node.inputs["Color"])
            links.new(node.outputs["Normal"], bsdf.inputs["Normal"])
        elif channel == "height":
            node = nodes.new("ShaderNodeBump")
            node.inputs["Strength"].default_value = strength
            node.inputs["Distance"].default_value = tile * 0.01
            before = bsdf.inputs["Normal"].links
            if before:  # đã có bản đồ pháp tuyến hay vân nổi: cộng thêm chứ không thay thế
                links.new(before[0].from_socket, node.inputs["Normal"])
            links.new(tex.outputs["Color"], node.inputs["Height"])
            links.new(node.outputs["Normal"], bsdf.inputs["Normal"])


def scale_bumps(mat, grains_per_metre):
    """Hạt càng mịn thì gờ càng thấp, nếu không vật nhỏ sẽ sần như vỏ cây."""
    for node in mat.node_tree.nodes:
        if node.type == "BUMP":
            node.inputs["Distance"].default_value = 0.06 / grains_per_metre


def plan_material(spec, refs):
    color = hex_color(spec, "base_color", "#B8B2A8")
    roughness = num(spec, "roughness", 0.5, 0.0, 1.0)
    wanted = items(spec, "textures")
    textures = [t for t in wanted
                if os.path.isfile(str(refs.get(str(t.get("reference_id")), {}).get("path", "")))]
    missing = [str(t.get("reference_id")) for t in wanted if t not in textures]
    channels = {t.get("channel") for t in textures}
    bump, scale, variation, stretch = PATTERNS.get(spec.get("pattern"), PATTERNS["none"])
    strength = num(spec, "pattern_strength", 0.5, 0.0, 1.0) * 2
    mat = make_material(
        str(spec.get("name") or "Vat lieu"), color,
        metallic=num(spec, "metallic", 0, 0, 1), roughness=roughness,
        transmission=num(spec, "transmission", 0, 0, 1), ior=num(spec, "ior", 1.45, 1.0, 3.0),
        coat=num(spec, "clearcoat", 0, 0, 1), emission=num(spec, "emission_strength", 0, 0, 200),
        bump=0 if channels & {"height", "normal_map"} else min(1, bump * strength), bump_scale=scale,
        variation=0 if "base_color" in channels else min(0.9, variation * strength), stretch=stretch,
    )
    scale_bumps(mat, scale)
    if stretch:
        nodes = mat.node_tree.nodes
        coords = next((n for n in nodes if n.type == "TEX_COORD"), None)
        if coords:
            mapping = next(n for n in nodes if n.type == "MAPPING")
            mat.node_tree.links.new(coords.outputs["UV"], mapping.inputs["Vector"])
    bsdf = principled(mat)
    bsdf.inputs["Coat Roughness"].default_value = num(spec, "clearcoat_roughness", 0.05, 0, 1)
    bsdf.inputs["Subsurface Weight"].default_value = num(spec, "subsurface", 0, 0, 1)
    bsdf.inputs["Subsurface Radius"].default_value = [max(0.05, c) for c in color]
    bsdf.inputs["Subsurface Scale"].default_value = 0.01
    # Bản đồ pháp tuyến phải nối trước để vân nổi (height) cộng thêm lên trên.
    textures.sort(key=lambda t: t.get("channel") == "height")
    add_textures(mat, textures, refs, roughness, color)
    mat["from_plan"] = True
    return mat, missing


def plan_shape(part):
    """Dựng một bộ phận quanh gốc toạ độ của nó. Trả về object chưa có vật liệu."""
    name, shape = str(part.get("name") or "Bo phan"), part.get("shape")
    size = Vector([max(1e-4, abs(s)) for s in vec(part, "size")])
    points = [tuple(num(p, axis, 0, -1000, 1000) for axis in "xyz") for p in items(part, "points")][:400]
    smooth = part.get("smooth") is True

    if shape == "box":
        return box(name, size, (0, 0, 0), None, round_by=0)
    if shape == "sphere":
        return ball(name, 0.5, (0, 0, 0), None, scale=size)
    if shape == "cylinder":
        obj = cylinder(name, 0.5, 1, (0, 0, 0), None, top=0.5 * num(part, "top_scale", 1, 0, 10), round_by=0)
        obj.data.transform(Matrix.Diagonal((*size, 1)))
        return obj
    if shape == "torus":
        minor = size.z / 2
        major = max(minor * 0.2, size.x / 2 - minor)
        ring = [(major + minor * math.cos(a), minor * math.sin(a)) for a in (i * math.tau / 48 for i in range(49))]
        obj = lathe(name, ring, None)
        bm = bmesh.new()
        bm.from_mesh(obj.data)
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=minor * 1e-3)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        bm.to_mesh(obj.data)
        bm.free()
        return obj
    if shape == "lathe":
        profile = [(num(p, "r", 0, 0, 1000), num(p, "z", 0, -1000, 1000)) for p in items(part, "profile")][:400]
        profile = [p for i, p in enumerate(profile) if i == 0 or p != profile[i - 1]]
        if len(profile) < 2 or max(r for r, _ in profile) < 1e-5:
            raise ValueError("lathe cần ít nhất 2 điểm profile")
        return lathe(name, smooth_profile(profile) if smooth else profile, None)
    if shape == "tube":
        points = [p for i, p in enumerate(points) if i == 0 or p != points[i - 1]]
        if len(points) < 2:
            raise ValueError("tube cần ít nhất 2 điểm")
        return tube(name, points, num(part, "radius", 0.01, 1e-4, 100), None, straight=not smooth)
    if shape == "extrude":
        outline = [p[:2] for i, p in enumerate(points) if i == 0 or p[:2] != points[i - 1][:2]]
        if len(outline) > 1 and outline[0] == outline[-1]:
            outline.pop()
        if len(outline) < 3:
            raise ValueError("extrude cần ít nhất 3 điểm")

        def build(bm):
            low = [bm.verts.new((x, y, 0)) for x, y in outline]
            high = [bm.verts.new((x, y, size.z)) for x, y in outline]
            bm.faces.new(low)
            bm.faces.new(high)
            for i in range(len(outline)):
                j = (i + 1) % len(outline)
                bm.faces.new((low[i], low[j], high[j], high[i]))
            bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        return from_bmesh(name, build, None)
    raise ValueError(f"không biết hình \"{shape}\"")


def copies_of(obj, part):
    """Nhân bản theo hàng hoặc vòng tròn. Bản gốc tính là bản đầu tiên."""
    base = Matrix.LocRotScale(vec(part, "position"), None, None)
    turn = [math.radians(a) for a in vec(part, "rotation_deg", 3600)]
    base @= Euler(turn, "XYZ").to_matrix().to_4x4()
    repeat = section(part, "repeat")
    mode, offset = repeat.get("mode"), vec(repeat, "offset")
    count = round(num(repeat, "count", 1, 1, MAX_COPIES)) if mode in ("linear", "radial") else 1
    result = []
    for i in range(count):
        copy = obj if i == 0 else obj.copy()
        if i:
            bpy.context.scene.collection.objects.link(copy)
        if mode == "radial":
            center = Matrix.Translation((offset.x, offset.y, 0))
            place = center @ Matrix.Rotation(i * math.tau / count, 4, "Z") @ center.inverted()
        else:
            place = Matrix.Translation(offset * i)
        copy.matrix_world = place @ base
        result.append(copy)
    return result


def cut(targets, cutters):
    """Trừ khối và ghi thẳng vào mesh, để khối cắt không còn trong cảnh lúc render."""
    for target in targets:
        for cutter in cutters:
            mod = target.modifiers.new("Cat", "BOOLEAN")
            mod.operation = "DIFFERENCE"
            mod.solver = "EXACT"
            mod.object = cutter
    bpy.context.view_layer.update()
    graph = bpy.context.evaluated_depsgraph_get()
    meshes = [bpy.data.meshes.new_from_object(t.evaluated_get(graph)) for t in targets]
    for target, mesh in zip(targets, meshes):
        target.modifiers.clear()
        if mesh.polygons:  # cắt mất sạch thì giữ hình cũ còn hơn mất cả bộ phận
            target.data = mesh


def add_uv(mesh, shape):
    """UV tính bằng mét: khối tròn thì quấn quanh trục đứng, còn lại chiếu theo hướng của từng mặt.

    Trục V luôn chạy theo chiều dài của bộ phận, nhờ vậy vân gỗ nằm dọc thanh gỗ.
    """
    layer = mesh.uv_layers.get("UV") or mesh.uv_layers.new(name="UV")
    mesh.uv_layers.active = layer
    around = shape in ("sphere", "cylinder", "lathe", "torus")
    radius = max((v.co.xy.length for v in mesh.vertices), default=0) if around else 0
    spans = [max((v.co[i] for v in mesh.vertices), default=0) - min((v.co[i] for v in mesh.vertices), default=0)
             for i in range(3)]
    for face in mesh.polygons:
        n = face.normal
        wrap = around and abs(n.z) < 0.8
        middle = math.atan2(face.center.y, face.center.x) if wrap else 0
        facing = max(range(3), key=lambda i: abs(n[i]))
        across, along = sorted((i for i in range(3) if i != facing), key=lambda i: spans[i])
        for loop in face.loop_indices:
            p = mesh.vertices[mesh.loops[loop].vertex_index].co
            if wrap:
                angle = math.atan2(p.y, p.x)
                # Mặt nằm vắt qua mối nối: kéo góc về cùng phía với tâm mặt.
                angle += math.tau * round((middle - angle) / math.tau)
                uv = (angle * radius, p.z)
            else:
                uv = (p[across], p[along])
            layer.data[loop].uv = uv


def build_from_plan(plan, refs):
    """Trả về (tên các bộ phận bị bỏ qua, ảnh tham chiếu bị thiếu, {tên bộ phận: các object})."""
    for obj in list(bpy.data.objects):
        bpy.data.objects.remove(obj)
    materials, missing, skipped = {}, [], []
    for spec in items(plan, "materials"):
        mat, lost = plan_material(spec, refs)
        materials[str(spec.get("name"))] = mat
        missing += lost
    fallback = None

    groups, cutters, total = {}, [], 0
    for part in items(plan, "parts")[:MAX_PARTS]:
        name = str(part.get("name") or "Bo phan")
        try:
            objects = copies_of(plan_shape(part), part)
        except (ValueError, ArithmeticError, RuntimeError) as error:
            skipped.append(f"{name} ({error})")
            continue
        total += len(objects)
        if total > MAX_OBJECTS:
            raise RuntimeError(f"Kịch bản có quá nhiều vật thể (hơn {MAX_OBJECTS}).")
        if part.get("cut_from"):
            cutters.append((str(part["cut_from"]), objects))
            continue
        mat = materials.get(str(part.get("material")))
        if mat is None:
            fallback = fallback or make_material("Mac dinh", srgb("#B8B2A8"), roughness=0.5)
            mat = fallback
        objects[0].data.materials.append(mat)
        for obj in objects:
            obj["shape"] = part.get("shape")
            obj["bevel"] = num(part, "bevel", 0, 0, 10)
        groups.setdefault(name, []).extend(objects)
    if not groups:
        raise RuntimeError(f"Không dựng được bộ phận nào. {'; '.join(skipped[:3])}")

    for target in {t for t, _ in cutters}:
        tools = [obj for t, objects in cutters if t == target for obj in objects]
        if target in groups:
            cut(groups[target], tools)
        else:
            skipped.append(f"phần cắt của {target}")
        for obj in tools:
            bpy.data.objects.remove(obj)

    done = set()
    for obj in (o for group in groups.values() for o in group):
        if obj.data.name not in done:
            done.add(obj.data.name)
            add_uv(obj.data, obj["shape"])
        width = min(obj["bevel"], 0.45 * min((d for d in obj.dimensions if d > 1e-6), default=0))
        if width > 1e-6 and obj["shape"] not in ("sphere", "torus", "tube"):
            bevel(obj, width)
        del obj["shape"], obj["bevel"]

    # AI hay tính lệch vài milimet: đặt cả vật đứng đúng trên mặt đất.
    lo, _ = scene_bounds(subject_meshes())
    for obj in subject_meshes():
        obj.matrix_world = Matrix.Translation((0, 0, -lo.z)) @ obj.matrix_world
    bpy.context.view_layer.update()
    return skipped, missing, groups


def around_subject(azimuth_deg, elevation_deg):
    """Hướng từ vật nhìn ra: 0 độ là phía trước (-Y), góc dương quay sang phía +X."""
    a, e = math.radians(azimuth_deg), math.radians(elevation_deg)
    return Vector((math.cos(e) * math.sin(a), -math.cos(e) * math.cos(a), math.sin(e)))


def light_from_plan(light, camera):
    """Ánh sáng theo kịch bản: bầu trời vật lý, hoặc bộ ba đèn với tỉ lệ key/fill/rim đã cho."""
    bpy.context.scene.view_settings.exposure = num(light, "exposure", 0, -3, 3)
    kind = light.get("kind")
    if kind == "sky":
        elevation = num(light, "sun_elevation_deg", 38, 1, 89)
        # Nắng thấp thì trời tối hơn nên nâng nhẹ độ sáng nền.
        return light_with_sky(elevation, 0.075 if elevation > 15 else 0.085, num(light, "sun_azimuth_deg", 52, -720, 720))

    lo, hi = scene_bounds(subject_meshes())
    center, radius = (lo + hi) / 2, max((hi - lo).length / 2, 0.001)
    night = kind == "night"
    fresh_background(0.05 if night else 0.16, srgb("#9FB4D8") if night else srgb("#FFF1E2"))
    key_at = num(light, "key_azimuth_deg", -43, -720, 720)
    key_up = num(light, "key_elevation_deg", 38, -10, 90)
    watts = 165 * radius * radius * num(light, "key_strength", 1, 0, 10) * (0.4 if night else 1)
    soft = num(light, "key_softness", 1.5, 0.05, 8)
    seen_from = num(camera, "azimuth_deg", 29, -720, 720)
    # Fill đối xứng với key qua máy ảnh, rim nằm phía sau vật và chéo với key.
    for name, azimuth, elevation, power, size, color in (
        ("Key", key_at, key_up, watts, soft, hex_color(light, "key_color", "#FFE3C4")),
        ("Fill", 2 * seen_from - key_at, 15, watts * num(light, "fill_ratio", 0.25, 0, 4), max(soft, 2.5), (1, 1, 1)),
        ("Rim", key_at + 180, 40, watts * num(light, "rim_ratio", 0.9, 0, 6), 1.4, hex_color(light, "rim_color", "#FFB37A")),
    ):
        if power > 0:
            add_area(name, center + around_subject(azimuth, elevation) * radius * 4.8, center, radius * size, power, color)
    return "Ba đèn (key, fill, rim) theo kịch bản"


# --------------------------------------------------------------------------- mở file có sẵn

def load_input(path):
    ext = os.path.splitext(path)[1].lower()
    if not os.path.isfile(path):
        raise RuntimeError(f"Không tìm thấy file: {path}")
    if ext not in IMPORTABLE:
        raise RuntimeError(f"Không mở được {ext}. Dùng một trong: {', '.join(IMPORTABLE)}")
    if ext == ".blend":
        bpy.ops.wm.open_mainfile(filepath=path)
        return
    for obj in list(bpy.data.objects):
        bpy.data.objects.remove(obj)
    if ext in (".glb", ".gltf"):
        bpy.ops.import_scene.gltf(filepath=path)
    elif ext == ".obj":
        bpy.ops.wm.obj_import(filepath=path)
    elif "fbx_import" in dir(bpy.ops.wm):
        bpy.ops.wm.fbx_import(filepath=path)
    else:
        bpy.ops.import_scene.fbx(filepath=path)


# --------------------------------------------------------------------------- tối ưu

def subject_meshes():
    return [o for o in bpy.context.scene.objects
            if o.type == "MESH" and not o.hide_render and not o.get("is_backdrop")]


def scene_bounds(objects):
    bpy.context.view_layer.update()
    corners = [o.matrix_world @ Vector(c) for o in objects for c in o.bound_box]
    if not corners:
        raise RuntimeError("Cảnh không có vật thể nào để render.")
    lo = Vector([min(c[i] for c in corners) for i in range(3)])
    hi = Vector([max(c[i] for c in corners) for i in range(3)])
    return lo, hi


def optimize_shading(objects):
    """Mặt cong mượt, cạnh gắt vẫn sắc. Bỏ qua mesh đã có pháp tuyến riêng."""
    done = set()
    for obj in objects:
        mesh = obj.data
        if mesh.library or not mesh.polygons:
            continue
        if mesh.name not in done:
            done.add(mesh.name)
            if mesh.has_custom_normals:
                continue
            mesh.shade_smooth()
            mesh.set_sharp_from_angle(angle=math.radians(35))
        if not mesh.has_custom_normals and not any(m.type == "WEIGHTED_NORMAL" for m in obj.modifiers):
            mod = obj.modifiers.new("Phap tuyen", "WEIGHTED_NORMAL")
            mod.keep_sharp = True
            mod.weight = 50
    return len(done)


COLOR_SOCKETS = {"Base Color", "Emission Color", "Color", "Subsurface Color", "Specular Tint", "Sheen Tint", "Coat Tint"}


def destination_sockets(node, seen=None):
    """Tên các chân của node shader mà ảnh này cuối cùng chảy vào."""
    seen = seen if seen is not None else set()
    if node in seen:
        return set()
    seen.add(node)
    names = set()
    for out in node.outputs:
        for link in out.links:
            target = link.to_node
            if target.type == "NORMAL_MAP" or target.type == "BUMP":
                names.add("Normal")
            elif any(s.type == "SHADER" for s in target.outputs):
                names.add(link.to_socket.name)
            elif target.type != "OUTPUT_MATERIAL":
                names |= destination_sockets(target, seen)
    return names


def optimize_textures(limit):
    stats = {"colorspace": 0, "packed": 0, "resized": 0, "missing": []}
    usage = {}
    for mat in bpy.data.materials:
        if mat.library or not mat.node_tree:
            continue
        for node in mat.node_tree.nodes:
            if node.type == "TEX_IMAGE" and node.image:
                usage.setdefault(node.image, set()).update(destination_sockets(node))
    for image, sockets in usage.items():
        if image.library or image.source != "FILE":
            continue
        if not image.packed_file and not os.path.isfile(bpy.path.abspath(image.filepath)):
            stats["missing"].append(image.name)
            continue
        if sockets and image.colorspace_settings.name in ("sRGB", "Non-Color"):
            wanted = "sRGB" if sockets & COLOR_SOCKETS else "Non-Color"
            if image.colorspace_settings.name != wanted:
                image.colorspace_settings.name = wanted
                stats["colorspace"] += 1
        width, height = image.size
        if max(width, height) > limit:
            k = limit / max(width, height)
            image.scale(max(1, round(width * k)), max(1, round(height * k)))
            image.pack()
            stats["resized"] += 1
        elif not image.packed_file:
            image.pack()
            stats["packed"] += 1
    return stats


# --------------------------------------------------------------------------- ánh sáng, máy ảnh

def world_nodes():
    scene = bpy.context.scene
    if scene.world is None:
        scene.world = bpy.data.worlds.new("World")
    if scene.world.node_tree is None:
        scene.world.use_nodes = True
    return scene.world.node_tree


def has_environment():
    world = bpy.context.scene.world
    if not world or not world.node_tree:
        return False
    return any(n.type in ("TEX_ENVIRONMENT", "TEX_SKY") for n in world.node_tree.nodes)


def fresh_background(strength, color=None):
    tree = world_nodes()
    tree.nodes.clear()
    background = tree.nodes.new("ShaderNodeBackground")
    output = tree.nodes.new("ShaderNodeOutputWorld")
    tree.links.new(background.outputs[0], output.inputs[0])
    background.inputs["Strength"].default_value = strength
    if color:
        background.inputs["Color"].default_value = (*color, 1)
    return tree, background


def light_with_hdri(path):
    if not os.path.isfile(path):
        raise RuntimeError(f"Không tìm thấy file HDRI: {path}")
    tree, background = fresh_background(1.0)
    env = tree.nodes.new("ShaderNodeTexEnvironment")
    env.image = bpy.data.images.load(path)
    tree.links.new(env.outputs["Color"], background.inputs["Color"])
    return "HDRI"


def light_with_sky(elevation_deg, strength, azimuth_deg=52):
    tree, background = fresh_background(strength)
    sky = tree.nodes.new("ShaderNodeTexSky")
    # Blender 5 đổi tên Nishita thành MULTIPLE_SCATTERING, nên chọn cái nào bản này có.
    available = {i.identifier for i in sky.bl_rna.properties["sky_type"].enum_items}
    sky.sky_type = next(t for t in ("MULTIPLE_SCATTERING", "NISHITA", "HOSEK_WILKIE") if t in available)
    if hasattr(sky, "sun_elevation"):
        sky.sun_elevation = math.radians(elevation_deg)
        # Mặc định nắng chiếu chéo từ phía trước bên phải. Blender đo góc từ +Y nên phải đổi.
        sky.sun_rotation = math.radians(180 - azimuth_deg)
        sky.sun_size = math.radians(1.6)
    for haze in ("aerosol_density", "dust_density"):
        if hasattr(sky, haze):
            setattr(sky, haze, 0.3)  # bớt bụi cho trời trong, bớt xám
    tree.links.new(sky.outputs["Color"], background.inputs["Color"])
    return f"Bầu trời vật lý ({sky.sky_type})"


def add_area(name, position, target, size, power, color):
    data = bpy.data.lights.new(name, "AREA")
    data.shape = "DISK"
    data.size = size
    data.energy = power
    data.color = color
    obj = bpy.data.objects.new(name, data)
    obj.location = position
    obj.rotation_euler = (target - position).to_track_quat("-Z", "Y").to_euler()
    bpy.context.scene.collection.objects.link(obj)


def light_three_point(dim=1.0, cool=False):
    lo, hi = scene_bounds(subject_meshes())
    center = (lo + hi) / 2
    radius = max((hi - lo).length / 2, 0.01)
    fresh_background(0.16 * dim, srgb("#9FB4D8") if cool else srgb("#FFF1E2"))
    # Công suất theo bình phương kích thước, để vật to hay nhỏ đều sáng như nhau.
    power = radius * radius * dim
    warm, neutral = srgb("#FFE3C4"), (1, 1, 1)
    key_color = srgb("#A9C4FF") if cool else warm
    add_area("Key", center + Vector((-2.6, -2.8, 3.0)) * radius, center, radius * 2.0, 165 * power, key_color)
    add_area("Fill", center + Vector((3.4, -2.2, 1.2)) * radius, center, radius * 3.2, 32 * power, neutral)
    add_area("Rim", center + Vector((1.6, 3.0, 2.8)) * radius, center, radius * 1.4, 190 * power, srgb("#FFB37A"))
    return "Ba đèn (key, fill, rim)"


def setup_lighting(mood, from_file, hdri):
    if hdri:
        return light_with_hdri(hdri)
    if from_file:
        if has_environment() or any(o.type == "LIGHT" for o in bpy.context.scene.objects):
            return "Giữ ánh sáng có sẵn trong file"
        return light_three_point()
    if mood == "day":
        return light_with_sky(38, 0.075)
    if mood == "sunset":
        return light_with_sky(7, 0.085)
    if mood == "night":
        return light_three_point(dim=0.35, cool=True)
    return light_three_point()


def setup_camera(mood, from_file, aspect, shot=None, groups=None):
    """`shot` là phần máy ảnh trong kịch bản AI, `groups` để tìm bộ phận cần lấy nét."""
    scene = bpy.context.scene
    if from_file and scene.camera:
        return "Giữ máy ảnh có sẵn trong file"
    meshes = subject_meshes()
    lo, hi = scene_bounds(meshes)
    center = (lo + hi) / 2
    data = bpy.data.cameras.new("May anh")
    data.lens = num(shot, "focal_length_mm", 70, 12, 300)
    cam = bpy.data.objects.new("May anh", data)
    scene.collection.objects.link(cam)
    scene.camera = cam
    # Ngoài trời thì hạ máy xuống ngang tầm mắt để thấy chân trời.
    outdoors = mood in ("day", "sunset", "night")
    direction = Vector((0.55, -1.0, 0.13 if outdoors else 0.38)).normalized()
    if shot:
        direction = around_subject(num(shot, "azimuth_deg", 29, -720, 720), num(shot, "elevation_deg", 15, -10, 88))
    cam.rotation_euler = (-direction).to_track_quat("-Z", "Y").to_euler()

    # Lùi máy tới khi mọi góc của vật nằm gọn trong khung, chừa lề (mặc định 18%).
    rotation = cam.rotation_euler.to_matrix().transposed()
    half_w = math.tan(data.angle / 2)
    half_h = half_w / aspect
    room = 1 + num(shot, "margin", 0.18, 0.02, 3)
    distance = 0.0
    for obj in meshes:
        for corner in obj.bound_box:
            p = rotation @ (obj.matrix_world @ Vector(corner) - center)
            distance = max(distance, p.z + room * max(abs(p.x) / half_w, abs(p.y) / half_h))
    cam.location = center + direction * distance
    if shot:
        # Góc máy thấp có thể chui xuống dưới mặt đất.
        cam.location.z = max(cam.location.z, (hi - lo).length * 0.03)
    data.clip_start = distance / 1000
    data.clip_end = distance * 100
    data.dof.use_dof = True
    data.dof.focus_distance = distance
    # Khẩu độ theo khoảng cách: nền mờ nhẹ, vật vẫn nét toàn bộ.
    data.dof.aperture_fstop = max(0.5, 8 * 4 / max(distance, 0.01)) if distance < 4 else 5.6
    if shot:
        f_stop = num(shot, "f_stop", 5.6, 0, 64)
        data.dof.use_dof = f_stop > 0
        data.dof.aperture_fstop = max(0.5, f_stop)
        focus = (groups or {}).get(str(shot.get("focus_part")))
        if focus:
            near, far = scene_bounds(focus)
            # Nét vào mặt trước của bộ phận, chỗ mắt nhìn thấy, thay vì vào tâm bên trong nó.
            target = (near + far) / 2 + direction * (far - near).length / 4
            data.dof.focus_distance = max(distance * 0.05, (cam.location - target).dot(direction))
    return f"Máy ảnh {data.lens:.0f}mm, tự canh khung"


# --------------------------------------------------------------------------- Cycles

def enable_gpu(choice):
    scene = bpy.context.scene
    if choice != "cpu":
        prefs = bpy.context.preferences.addons["cycles"].preferences
        for kind in ([choice.upper()] if choice != "auto" else ["OPTIX", "CUDA", "HIP"]):
            try:
                prefs.compute_device_type = kind
            except TypeError:
                continue  # bản Blender này không hỗ trợ loại GPU đó
            prefs.refresh_devices()
            gpus = [d for d in prefs.devices if d.type == kind]
            if gpus:
                for d in prefs.devices:
                    d.use = d.type == kind
                scene.cycles.device = "GPU"
                return f"{kind}: {', '.join(d.name for d in gpus)}"
    scene.cycles.device = "CPU"
    return "CPU"


def configure_cycles(args):
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    device = enable_gpu(args.device)

    cycles = scene.cycles
    cycles.samples = args.samples
    cycles.use_adaptive_sampling = True
    cycles.adaptive_threshold = 0.01
    cycles.max_bounces = 12
    cycles.transmission_bounces = 12
    cycles.transparent_max_bounces = 8
    cycles.sample_clamp_indirect = 10
    cycles.use_denoising = args.denoise
    if args.denoise:
        cycles.denoiser = "OPENIMAGEDENOISE"
        cycles.denoising_input_passes = "RGB_ALBEDO_NORMAL"
        cycles.denoising_prefilter = "ACCURATE"
        if hasattr(cycles, "denoising_use_gpu"):
            cycles.denoising_use_gpu = cycles.device == "GPU"
        for layer in scene.view_layers:
            layer.cycles.denoising_store_passes = True

    width, height = RESOLUTIONS[args.resolution]
    render = scene.render
    render.resolution_x, render.resolution_y = width, height
    render.resolution_percentage = 100
    render.use_persistent_data = False

    scene.display_settings.display_device = "sRGB"
    scene.view_settings.view_transform = "AgX"
    scene.view_settings.look = "AgX - Medium High Contrast"

    settings = render.image_settings
    if hasattr(settings, "media_type"):
        settings.media_type = "IMAGE"
    settings.file_format = "PNG"
    settings.color_mode = "RGBA"
    settings.color_depth = "16"
    settings.compression = 30
    return device, width, height


def render_image(path, samples):
    last = {"percent": -1}

    def on_stats(info, *_):
        match = re.search(r"Sample (\d+)/(\d+)", info) if isinstance(info, str) else None
        if not match:
            return
        done, total = int(match[1]), int(match[2])
        percent = 30 + 55 * done / max(total, 1)
        if percent - last["percent"] >= 2:
            last["percent"] = percent
            report("render", percent, f"Đang render: mẫu {done}/{total}")

    bpy.app.handlers.render_stats.append(on_stats)
    bpy.context.scene.render.filepath = path
    started = time.time()
    try:
        bpy.ops.render.render(write_still=True)
    finally:
        bpy.app.handlers.render_stats.remove(on_stats)
    if not os.path.isfile(path):
        raise RuntimeError("Cycles chạy xong nhưng không ghi được file ảnh.")
    return round(time.time() - started, 1)


# --------------------------------------------------------------------------- xuất file

def write_preview(png, jpg):
    image = bpy.data.images.load(png)
    width, height = image.size
    image.scale(PREVIEW_WIDTH, round(PREVIEW_WIDTH * height / width))
    image.file_format = "JPEG"
    image.filepath_raw = jpg
    image.save()
    bpy.data.images.remove(image)


def flatten_for_gltf():
    """glTF không chứa được texture sinh bằng node. Bỏ các dây đó để file giữ đúng màu gốc."""
    for mat in bpy.data.materials:
        bsdf = principled(mat) if mat.node_tree else None
        if not bsdf:
            continue
        from_plan = mat.get("from_plan", False)
        for socket in bsdf.inputs:
            for link in list(socket.links):
                stack, seen, uses_image = [link.from_node], set(), False
                while stack:
                    node = stack.pop()
                    if node in seen:
                        continue
                    seen.add(node)
                    uses_image |= node.type in ("TEX_IMAGE", "VERTEX_COLOR", "ATTRIBUTE")
                    if from_plan and node.type == "TEX_IMAGE":
                        image_node = node
                    stack.extend(l.from_node for s in node.inputs for l in s.links)
                if not uses_image:
                    mat.node_tree.links.remove(link)
                elif from_plan and link.from_node.type not in ("TEX_IMAGE", "NORMAL_MAP"):
                    # glTF không có phép trộn hay vân nổi: màu thì dùng thẳng ảnh, còn lại bỏ.
                    mat.node_tree.links.remove(link)
                    if socket.name == "Base Color":
                        mat.node_tree.links.new(image_node.outputs["Color"], socket)


def export_glb(path, draco):
    flatten_for_gltf()
    if bpy.context.object and bpy.context.object.mode != "OBJECT":
        bpy.ops.object.mode_set(mode="OBJECT")
    chosen = set(subject_meshes())
    for obj in bpy.context.view_layer.objects:
        obj.select_set(obj in chosen)
    bpy.ops.export_scene.gltf(
        filepath=path,
        export_format="GLB",
        use_selection=True,
        export_apply=True,
        export_draco_mesh_compression_enable=draco,
        export_draco_mesh_compression_level=6,
    )
    return os.path.getsize(path)


# --------------------------------------------------------------------------- chạy

def run(args):
    global RENDER_PATH
    png = os.path.abspath(args.output)
    if not png.lower().endswith(".png"):
        png += ".png"
    stem = png[:-4]
    RENDER_PATH = png
    os.makedirs(os.path.dirname(png), exist_ok=True)

    if bpy.app.version < (4, 2, 0):
        raise RuntimeError(f"Cần Blender 4.2 trở lên, máy đang dùng {bpy.app.version_string}.")
    report("start", 2, f"Blender {bpy.app.version_string} đã mở", blenderVersion=bpy.app.version_string)

    understood, groups, plan, refs = None, None, {}, {}
    if args.refs_json:
        refs = load_references(os.path.abspath(args.refs_json))
    if args.script_json:
        plan = load_plan(os.path.abspath(args.script_json))
        mood = None
        skipped, missing, groups = build_from_plan(plan, refs)
        add_floor(mood, section(plan, "ground") or {"kind": "studio"})
        message = f"Đã dựng {len(groups)} bộ phận theo kịch bản"
        if skipped:
            message += f". Bỏ qua: {', '.join(skipped[:5])}"
        if missing:
            message += f". Thiếu ảnh tham chiếu: {', '.join(sorted(set(missing)))}"
        report("scene", 10, message)
    elif args.input:
        load_input(os.path.abspath(args.input))
        mood = None
        report("scene", 10, f"Đã mở {os.path.basename(args.input)}")
    else:
        mood, understood = build_from_prompt(args.prompt)
        add_floor(mood)
        if understood["recognized"]:
            message = "Đã dựng cảnh từ prompt"
        else:
            message = "Không nhận ra vật thể nào trong prompt, dựng quả cầu mẫu"
        report("scene", 10, message, understood=understood)

    count = optimize_shading(subject_meshes())
    report("shading", 15, f"Đã làm mượt {count} mesh")

    textures = optimize_textures(args.max_texture)
    note = f"Texture: sửa không gian màu {textures['colorspace']}, đóng gói {textures['packed']}, thu nhỏ {textures['resized']}"
    if textures["missing"]:
        note += f". Thiếu file: {', '.join(textures['missing'])}"
    report("textures", 18, note)

    width, height = RESOLUTIONS[args.resolution]
    shot = section(plan, "camera")
    if plan and not args.hdri:
        lighting = light_from_plan(section(plan, "lighting"), shot)
    else:
        lighting = setup_lighting(mood, bool(args.input), args.hdri)
    camera = setup_camera(mood, bool(args.input), width / height, shot, groups)
    report("lighting", 22, f"{lighting}. {camera}", lighting=lighting)

    device, width, height = configure_cycles(args)
    denoiser = "OpenImageDenoise (Albedo + Normal)" if args.denoise else "Tắt"
    report("engine", 26, f"Cycles trên {device}, {width}x{height}, {args.samples} mẫu",
           device=device, denoiser=denoiser, samples=args.samples, width=width, height=height)

    # Lưu trước khi render: lỡ render lỗi thì vẫn còn cảnh để mở lại.
    bpy.ops.wm.save_as_mainfile(filepath=stem + ".blend", compress=True, copy=True)

    report("render", 30, "Bắt đầu render")
    seconds = render_image(png, args.samples)
    report("render", 86, f"Render xong sau {seconds} giây", renderSeconds=seconds)

    write_preview(png, stem + "-preview.jpg")
    report("preview", 90, "Đã tạo ảnh xem nhanh")

    glb_bytes = export_glb(stem + ".glb", args.draco)
    report("glb", 97, f"Đã xuất .glb, {glb_bytes / 1024:.0f} KB")

    result = {
        "prompt": args.prompt, "input": args.input, "preset": args.preset,
        "width": width, "height": height, "samples": args.samples, "denoiser": denoiser,
        "device": device, "lighting": lighting, "draco": args.draco, "renderSeconds": seconds,
        "totalSeconds": round(time.time() - STARTED, 1), "glbBytes": glb_bytes,
        "pngBytes": os.path.getsize(png), "blenderVersion": bpy.app.version_string,
        "understood": understood,
        "references": [{k: r.get(k, "") for k in ("id", "role", "note")}
                       for r in {str(r.get("id")): r for r in refs.values()}.values()],
    }
    # Ghi .json sau cùng: có file này nghĩa là cả bộ đã đầy đủ.
    with open(stem + ".json", "w", encoding="utf-8") as f:
        json.dump(result, f, ensure_ascii=False, indent=2)
    report("done", 100, "Hoàn tất", status="completed", **{k: result[k] for k in ("renderSeconds", "totalSeconds")})
    if not bpy.app.background:
        # Bước xuất .glb đã gỡ texture node khỏi cảnh đang mở. Mở lại bản lưu để sửa tiếp với đủ vật liệu.
        bpy.ops.wm.open_mainfile(filepath=stem + ".blend")


def main():
    try:
        run(parse_args())
    except Exception as error:
        traceback.print_exc()
        report("error", 100, str(error), status="error")
        if bpy.app.background:
            sys.exit(1)


if bpy.app.background:
    main()
else:
    # Có cửa sổ: đợi Blender vẽ xong giao diện rồi mới bắt đầu.
    bpy.app.timers.register(lambda: main(), first_interval=0.5)
