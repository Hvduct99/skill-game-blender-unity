import { readFile } from "node:fs/promises";
import type { RenderScript } from "@/lib/pipelineSchemas";
import type { ReferenceImage, ReferenceRole } from "@/types/orchestrate";
import type { ContentPart } from "./llm";
import { extOf, MEDIA_TYPES, uploadPath } from "./uploads";

/** Hướng dẫn viết bằng tiếng Anh vì các model rẻ hiểu chắc hơn. Phần chữ trả về theo ngôn ngữ của người dùng. */

const ROLE_MEANING: Record<ReferenceRole, string> = {
  geometry_shape: "copy its proportions, silhouette and parts",
  material_texture: "copy its surface: color, grain, roughness, relief. It can also be used as an image texture",
  lighting_mood: "copy its light direction, softness, contrast and color temperature",
  camera_angle: "copy its viewpoint, lens feel, framing and depth of field",
};

export const PLANNER_SYSTEM = `You plan photorealistic product-style renders that will be built from scratch in Blender with Python (bpy) and rendered in Cycles.

From the user's request and reference images, write the render script. A second model turns it into exact numbers without talking to you, so be concrete: real-world sizes in metres, ratios between parts, and where each part touches its neighbours.

- Each reference image has an id, a role and sometimes a note. Follow the role; a note overrides everything else about that image.
- When a reference shows the geometry, measure it: compare part widths and heights to the whole and describe the profile from bottom to top.
- Break the subject into parts that simple shapes can build: boxes, spheres, cylinders, cones, tori, revolved profiles, swept tubes, extruded outlines, and shapes cut out of other shapes. Include the small parts that make it believable, such as handles, rims, feet, seams and thickness.
- Use physically plausible materials. metallic is 0 or 1 except for worn or painted metal.
- List in reference_ids the material_texture images that a material copies.
- blender_steps is the build order.
- downstream_tasks is only for work after the render, such as importing into Unity. Leave it empty if the request does not call for any.
- Write descriptions in the language of the request. Keep names short and unique.`;

export const EXECUTOR_SYSTEM = `You turn a render script into the exact parameters a Blender script executes. The script builds only what you list, so the picture is as good as your geometry.

Coordinates: metres, Z is up, the ground is z = 0, and the subject's front faces -Y. Place the subject around x = 0, y = 0, standing on the ground.

Each part is built around its own origin, rotated by rotation_deg (XYZ order), then moved to position:
- box: centred, size = full width, depth, height.
- sphere: centred, size = the three diameters.
- cylinder: centred, axis along Z, size x and y = diameters, z = height. top_scale below 1 tapers it, 0 makes a cone.
- torus: centred, lying flat, size.x = outer diameter, size.z = thickness.
- lathe: profile points (r, z) listed along the outline and revolved around Z, origin at z = 0. For a hollow vessel go up the outside, over the rim and down the inside, starting and ending at r = 0.
- tube: a round bar with the given radius swept along points, relative to position.
- extrude: a closed outline (x, y of points, no repeated last point), extruded from z = 0 up to size.z. Rotate it to stand it up.
Fill fields a shape does not use with 0 or an empty array.

repeat makes copies: linear steps by offset, radial spreads count copies evenly around a vertical axis through offset x, y. count includes the original.
cut_from subtracts this shape from another part. Make the cutting shape stick out past the surface so the cut is clean.

Getting it to look real:
- Real edges are never razor sharp: give hard-edged parts a bevel, about 1 to 3 percent of the part's smallest size, more for soft items such as cushions.
- Parts that touch should overlap by a fraction of a millimetre. Never leave two surfaces in exactly the same plane.
- Glass and liquid need real wall thickness.
- Use enough parts to read as the real object, up to about 60.

Textures: reference_id must be a material_texture image from the list. Use base_color to put the photo on the surface, only when the photo is a fairly flat, evenly lit view of the material. photo_roughness and height take surface detail from the same photo; keep their strength around 0.2 to 0.5. The *_map channels are only for images that really are such maps. With no usable texture, use pattern instead.

Camera: azimuth 0 looks at the front, positive turns toward the subject's +X side. Lighting angles use the same convention. For sky, a sun 90 or more degrees away from the camera azimuth gives side or back light.
Set ground.kind to studio for a seamless backdrop, plain for flat ground outdoors, grass for a lawn. Match lighting.kind to the script's environment.

Follow the script and the references. When they disagree, the references win for what their role covers.`;

/** Ảnh kèm mã ngắn (ref_1, ref_2...) để AI gọi tên ảnh mà không phải chép tên file dài. */
export async function referenceParts(references: ReferenceImage[]): Promise<ContentPart[]> {
  const parts = await Promise.all(
    references.map(async (ref, i): Promise<ContentPart[]> => {
      const note = ref.note ? ` User's note: ${ref.note}` : "";
      return [
        { type: "text", text: `Reference ref_${i + 1}, role ${ref.role}: ${ROLE_MEANING[ref.role]}.${note}` },
        {
          type: "image",
          mediaType: MEDIA_TYPES[extOf(ref.id)],
          data: (await readFile(uploadPath(ref.id))).toString("base64"),
        },
      ];
    }),
  );
  return parts.flat();
}

export const plannerRequest = (prompt: string): ContentPart => ({
  type: "text",
  text: `Request: ${prompt || "Recreate what the reference images show."}`,
});

export const executorRequest = (prompt: string, script: RenderScript): ContentPart => ({
  type: "text",
  text: `Request: ${prompt || "Recreate what the reference images show."}\n\nRender script:\n${JSON.stringify(script)}`,
});
