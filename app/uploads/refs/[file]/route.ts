import { readFile } from "node:fs/promises";
import path from "node:path";
import { extOf, MEDIA_TYPES, UPLOAD_DIR, UPLOAD_NAME } from "@/lib/server/uploads";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Giống app/renders: `next start` không tự phục vụ file thêm vào public/ sau khi build. */
export async function GET(_: Request, { params }: { params: { file: string } }) {
  if (UPLOAD_NAME.test(params.file)) {
    try {
      const bytes = await readFile(path.join(UPLOAD_DIR, params.file));
      return new Response(new Uint8Array(bytes), {
        headers: {
          "Content-Type": MEDIA_TYPES[extOf(params.file)],
          "Cache-Control": "private, max-age=31536000, immutable",
        },
      });
    } catch {
      // Ảnh đã bị xoá: trả 404 bên dưới.
    }
  }
  return new Response("Không có file này", { status: 404 });
}
