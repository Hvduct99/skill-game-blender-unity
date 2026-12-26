"use client";

import { useCallback, useRef, useState } from "react";
import type { ReferenceImage } from "@/types/orchestrate";

export const MAX_REFERENCES = 6;
const MAX_SIDE = 2048;
const MAX_BYTES = 4 * 1024 * 1024;
const ACCEPTED = ["image/png", "image/jpeg", "image/webp"];

/** Thu ảnh lớn về tối đa 2048 px. Đủ nét để AI xem và để làm texture, mà gửi đi nhanh và rẻ. */
async function shrink(file: File): Promise<File> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new Error(`Không đọc được ${file.name}. Dùng ảnh PNG, JPG hoặc WebP.`);
  }
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  if (scale === 1 && file.size <= MAX_BYTES && ACCEPTED.includes(file.type)) {
    bitmap.close();
    return file;
  }
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const context = canvas.getContext("2d")!;
  // JPG không có nền trong suốt, để trống thì chỗ trong suốt sẽ thành đen.
  context.fillStyle = "#FFFFFF";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.92));
  if (!blob) throw new Error(`Không thu nhỏ được ${file.name}.`);
  return new File([blob], file.name.replace(/\.\w+$/, "") + ".jpg", { type: "image/jpeg" });
}

export const referenceUrl = (id: string) => `/uploads/refs/${id}`;

/** Danh sách ảnh tham chiếu đang gắn với prompt. */
export function useReferences() {
  const [references, setReferences] = useState<ReferenceImage[]>([]);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** Ảnh đã dùng cho một lần render: giữ file lại để còn so sánh trước và sau. */
  const used = useRef(new Set<string>());

  const add = useCallback(
    async (files: File[]) => {
      const room = MAX_REFERENCES - references.length;
      if (!files.length) return;
      setError(files.length > room ? `Tối đa ${MAX_REFERENCES} ảnh, phần thừa không được thêm.` : null);
      if (room <= 0) return;
      setUploading(true);
      try {
        const body = new FormData();
        for (const file of await Promise.all(files.slice(0, room).map(shrink))) body.append("files", file);
        const response = await fetch("/api/upload-ref", { method: "POST", body });
        const data = await response.json().catch(() => null);
        if (!response.ok) throw new Error(data?.message ?? "Không tải được ảnh lên.");
        const added = (data.images as { id: string }[]).map(
          ({ id }): ReferenceImage => ({ id, role: "geometry_shape", note: "" }),
        );
        setReferences((all) => [...all, ...added].slice(0, MAX_REFERENCES));
      } catch (e) {
        setError(e instanceof Error ? e.message : "Không tải được ảnh lên.");
      } finally {
        setUploading(false);
      }
    },
    [references.length],
  );

  const update = useCallback(
    (id: string, patch: Partial<Omit<ReferenceImage, "id">>) =>
      setReferences((all) => all.map((r) => (r.id === id ? { ...r, ...patch } : r))),
    [],
  );

  const remove = useCallback((id: string) => {
    setError(null);
    setReferences((all) => all.filter((r) => r.id !== id));
    if (!used.current.has(id)) {
      void fetch(`/api/upload-ref?id=${encodeURIComponent(id)}`, { method: "DELETE" }).catch(() => {});
    }
  }, []);

  const markUsed = useCallback(() => references.forEach((r) => used.current.add(r.id)), [references]);

  return { references, uploading, error, add, update, remove, markUsed };
}

export type References = ReturnType<typeof useReferences>;
