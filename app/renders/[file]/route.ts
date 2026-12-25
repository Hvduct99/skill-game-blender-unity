import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import { RENDER_DIR } from "@/lib/server/renders";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const TYPES: Record<string, string> = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".glb": "model/gltf-binary",
  ".blend": "application/octet-stream",
};

/**
 * `next start` chỉ phục vụ các file có trong public/ lúc build, nên ảnh render sau đó sẽ bị 404.
 * Route này trả các file đó. Ở `next dev`, public/ được ưu tiên và route này không chạy tới.
 */
export async function GET(_: Request, { params }: { params: { file: string } }) {
  const type = TYPES[path.extname(params.file)];
  if (!type || !/^render-\d+(-preview)?\.\w+$/.test(params.file)) {
    return new Response("Không có file này", { status: 404 });
  }
  const file = path.join(RENDER_DIR, params.file);
  try {
    const { size } = await stat(file);
    return new Response(Readable.toWeb(createReadStream(file)) as ReadableStream, {
      headers: {
        "Content-Type": type,
        "Content-Length": String(size),
        "Cache-Control": "private, max-age=31536000, immutable",
      },
    });
  } catch {
    return new Response("Không có file này", { status: 404 });
  }
}
