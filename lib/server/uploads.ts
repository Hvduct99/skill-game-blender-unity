import { existsSync } from "node:fs";
import path from "node:path";
import { SetupError } from "./guard";

export const UPLOAD_DIR = path.join(process.cwd(), "public", "uploads", "refs");
export const UPLOAD_NAME = /^[0-9a-f-]{36}\.(png|jpg|webp)$/;
export const MAX_REFERENCES = 6;
/** Trình duyệt đã thu nhỏ ảnh trước khi gửi, nên lớn hơn mức này là bất thường. */
export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;

export const MEDIA_TYPES = { png: "image/png", jpg: "image/jpeg", webp: "image/webp" } as const;
export type ImageExt = keyof typeof MEDIA_TYPES;

export const extOf = (id: string) => path.extname(id).slice(1) as ImageExt;

/** Nhìn vào nội dung file, không tin đuôi file hay kiểu mà trình duyệt khai. */
export function sniffImage(bytes: Buffer): ImageExt | null {
  if (bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "png";
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "jpg";
  if (bytes.toString("latin1", 0, 4) === "RIFF" && bytes.toString("latin1", 8, 12) === "WEBP") return "webp";
  return null;
}

export function uploadPath(id: unknown): string {
  if (typeof id !== "string" || !UPLOAD_NAME.test(id)) throw new SetupError("Mã ảnh tham chiếu không hợp lệ.");
  const file = path.join(UPLOAD_DIR, id);
  if (!existsSync(file)) throw new SetupError("Một ảnh tham chiếu không còn trên máy. Bỏ ảnh đó ra rồi thêm lại.");
  return file;
}
