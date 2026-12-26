import { z } from "zod";

/**
 * Hợp đồng dữ liệu giữa hai giai đoạn AI và script Blender.
 *
 * Mọi trường đều bắt buộc và không có kiểu "null hoặc": chế độ JSON nghiêm ngặt của các hãng đòi vậy.
 * "Không dùng" được ghi bằng mảng rỗng, chuỗi rỗng hoặc số 0. Giới hạn của số chỉ ghi trong phần mô tả,
 * còn script Blender tự ép về khoảng cho phép.
 */

const xyz = z.object({ x: z.number(), y: z.number(), z: z.number() });
const hex = z.string().describe("sRGB hex like #A0522D");

// ------------------------------------------------------------------ giai đoạn 1: kịch bản

export const renderScriptSchema = z.object({
  subject_breakdown: z.object({
    subject: z.string().describe("Short name of what is being rendered"),
    proportions: z.string().describe("Overall real-world size in metres and key ratios"),
    silhouette: z.string(),
    parts: z.array(
      z.object({
        name: z.string(),
        shape: z.string().describe("Geometric description: primitive, profile, curvature"),
        dimensions: z.string().describe("In metres"),
        placement: z.string(),
        material: z.string().describe("A name from material_specs"),
      }),
    ),
  }),
  camera_plan: z.object({
    focal_length_mm: z.number(),
    framing: z.string(),
    angle: z.string(),
    depth_of_field: z.string(),
  }),
  lighting_plan: z.object({
    environment: z.enum(["studio", "sky", "night"]),
    environment_detail: z.string().describe("Sky (Nishita) sun position or studio set-up"),
    key_fill_rim_ratio: z.object({ key: z.number(), fill: z.number(), rim: z.number() }),
    shadows: z.string(),
  }),
  material_specs: z.array(
    z.object({
      name: z.string(),
      base_color: hex,
      roughness: z.number().describe("0 to 1"),
      metallic: z.number().describe("0 to 1"),
      normal_bump: z.string(),
      subsurface: z.number().describe("0 to 1"),
      clearcoat: z.number().describe("0 to 1"),
      reference_ids: z.array(z.string()).describe("Reference images this material copies, or empty"),
    }),
  ),
  blender_steps: z.array(
    z.object({ order: z.number(), operation: z.string(), target: z.string(), detail: z.string() }),
  ),
  downstream_tasks: z.array(
    z.object({ tool: z.enum(["unity", "cmd", "optimize"]), task: z.string() }),
  ),
});

export type RenderScript = z.infer<typeof renderScriptSchema>;

// ------------------------------------------------------------------ giai đoạn 2: thông số

/** Script Blender chỉ hiểu các phép dựng có trong đây. AI không gửi được mã Python sang. */
export const executionPlanSchema = z.object({
  summary: z.string().describe("One sentence for the user, in the language of the request"),
  materials: z.array(
    z.object({
      name: z.string(),
      base_color: hex,
      roughness: z.number().describe("0 to 1"),
      metallic: z.number().describe("0 to 1"),
      transmission: z.number().describe("0 to 1, 1 = clear glass or liquid"),
      ior: z.number().describe("1 to 2.5, usually 1.45"),
      clearcoat: z.number().describe("0 to 1"),
      clearcoat_roughness: z.number().describe("0 to 1"),
      subsurface: z.number().describe("0 to 1"),
      emission_strength: z.number().describe("0 = not a light source"),
      pattern: z
        .enum(["none", "fine_grain", "wood_grain", "stone", "brushed", "fabric"])
        .describe("Procedural surface detail; use none when a texture already gives it"),
      pattern_strength: z.number().describe("0 to 1"),
      textures: z.array(
        z.object({
          reference_id: z.string(),
          channel: z.enum([
            "base_color",
            "photo_roughness",
            "height",
            "roughness_map",
            "metallic_map",
            "normal_map",
          ]),
          tile_size: z.number().describe("Metres covered by one repeat of the image"),
          strength: z.number().describe("0 to 1"),
        }),
      ),
    }),
  ),
  parts: z.array(
    z.object({
      name: z.string(),
      shape: z.enum(["box", "sphere", "cylinder", "torus", "lathe", "tube", "extrude"]),
      material: z.string().describe("Exact name from materials"),
      position: xyz,
      rotation_deg: xyz,
      size: xyz,
      top_scale: z.number().describe("cylinder only: 1 = straight, 0 = cone"),
      radius: z.number().describe("tube only, else 0"),
      profile: z.array(z.object({ r: z.number(), z: z.number() })).describe("lathe only, else empty"),
      points: z.array(xyz).describe("tube path, or extrude outline using x and y; else empty"),
      smooth: z.boolean().describe("Round out a lathe profile or tube path through its points"),
      bevel: z.number().describe("Edge rounding in metres, 0 = none"),
      repeat: z.object({
        mode: z.enum(["none", "linear", "radial"]),
        count: z.number(),
        offset: xyz.describe("linear: step between copies. radial: centre of the circle (x, y)"),
      }),
      cut_from: z.string().describe("Name of the part this shape is subtracted from, or empty"),
    }),
  ),
  ground: z.object({
    kind: z.enum(["studio", "grass", "plain"]),
    color: hex,
    roughness: z.number().describe("0 to 1"),
  }),
  camera: z.object({
    focal_length_mm: z.number().describe("18 to 200"),
    azimuth_deg: z.number().describe("0 = front, 90 = from the subject's +X side"),
    elevation_deg: z.number().describe("-5 to 85"),
    margin: z.number().describe("Empty border around the subject, 0.05 to 1"),
    f_stop: z.number().describe("0 = no depth of field"),
    focus_part: z.string().describe("Part name, or empty for the centre"),
  }),
  lighting: z.object({
    kind: z.enum(["studio", "sky", "night"]),
    exposure: z.number().describe("Stops, -2 to 2, usually 0"),
    sun_elevation_deg: z.number().describe("sky only, 2 to 85"),
    sun_azimuth_deg: z.number().describe("sky only, same convention as the camera"),
    key_azimuth_deg: z.number(),
    key_elevation_deg: z.number(),
    key_strength: z.number().describe("1 = normal"),
    key_softness: z.number().describe("Lamp size relative to the subject, 0.2 hard to 4 soft"),
    key_color: hex,
    fill_ratio: z.number().describe("Fill strength relative to key, usually 0.1 to 0.6"),
    rim_ratio: z.number().describe("Rim strength relative to key, usually 0.3 to 1.5"),
    rim_color: hex,
  }),
});

export type ExecutionPlan = z.infer<typeof executionPlanSchema>;
