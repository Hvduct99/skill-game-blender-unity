import { randomUUID } from "node:crypto";
import { mkdir, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { badRequest, forbidden, isLocal, SetupError } from "@/lib/server/guard";
import { MAX_REFERENCES, MAX_UPLOAD_BYTES, sniffImage, UPLOAD_DIR, uploadPath } from "@/lib/server/uploads";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Nhận nhiều ảnh trong trường `files`, lưu vào public/uploads/refs/ với tên ngẫu nhiên. */
export async function POST(request: Request) {
  if (!isLocal(request)) return forbidden();
  try {
    const files = (await request.formData()).getAll("files").filter((f): f is File => f instanceof File);
    if (!files.length) throw new SetupError("Chưa có ảnh nào.");
    if (files.length > MAX_REFERENCES) throw new SetupError(`Tối đa ${MAX_REFERENCES} ảnh.`);

    const checked = await Promise.all(
      files.map(async (file) => {
        if (file.size > MAX_UPLOAD_BYTES) throw new SetupError(`Ảnh ${file.name} nặng quá 5 MB.`);
        const bytes = Buffer.from(await file.arrayBuffer());
        const ext = sniffImage(bytes);
        if (!ext) throw new SetupError(`${file.name} không phải ảnh PNG, JPG hay WebP.`);
        return { bytes, id: `${randomUUID()}.${ext}` };
      }),
    );
    // Kiểm tra hết rồi mới ghi, để một ảnh hỏng không để lại nửa bộ trên ổ đĩa.
    await mkdir(UPLOAD_DIR, { recursive: true });
    await Promise.all(checked.map(({ id, bytes }) => writeFile(path.join(UPLOAD_DIR, id), bytes)));
    return Response.json({ images: checked.map(({ id }) => ({ id, url: `/uploads/refs/${id}` })) });
  } catch (error) {
    return badRequest(error);
  }
}

export async function DELETE(request: Request) {
  if (!isLocal(request)) return forbidden();
  try {
    await unlink(uploadPath(new URL(request.url).searchParams.get("id")));
    return Response.json({ ok: true });
  } catch (error) {
    return badRequest(error);
  }
}
