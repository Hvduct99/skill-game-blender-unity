"use client";

import { ImagePlus, Loader2, X } from "lucide-react";
import { useRef } from "react";
import { MAX_REFERENCES, referenceUrl, type References } from "@/lib/useReferences";
import type { ReferenceRole } from "@/types/orchestrate";

export const REFERENCE_ROLES: Record<ReferenceRole, { label: string; hint: string }> = {
  geometry_shape: { label: "Hình dáng", hint: "Ví dụ: giữ đúng dáng mái nhà" },
  material_texture: { label: "Chất liệu", hint: "Ví dụ: lấy vân gỗ và độ nhám" },
  lighting_mood: { label: "Ánh sáng", hint: "Ví dụ: nắng chiều, bóng dài" },
  camera_angle: { label: "Góc máy", hint: "Ví dụ: chụp ngang tầm mắt" },
};

/** Nút chọn ảnh. Danh sách ảnh nằm riêng ở ReferenceList. */
export function AddReference({ refs, disabled }: { refs: References; disabled: boolean }) {
  const input = useRef<HTMLInputElement>(null);
  const full = refs.references.length >= MAX_REFERENCES;
  return (
    <>
      <input
        ref={input}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        multiple
        hidden
        aria-label="Chọn ảnh tham chiếu"
        onChange={(e) => {
          void refs.add([...(e.target.files ?? [])]);
          e.target.value = ""; // để chọn lại đúng file vừa bỏ ra vẫn được
        }}
      />
      <button
        type="button"
        className="grid w-11 shrink-0 place-items-center rounded-lg bg-orange-100/80 text-orange-900 transition-colors hover:bg-orange-200 disabled:cursor-not-allowed disabled:opacity-50"
        title={full ? `Đã đủ ${MAX_REFERENCES} ảnh` : "Thêm ảnh tham chiếu, hoặc kéo thả ảnh vào đây"}
        aria-label="Thêm ảnh tham chiếu"
        disabled={disabled || full || refs.uploading}
        onClick={() => input.current?.click()}
      >
        {refs.uploading ? <Loader2 className="h-5 w-5 animate-spin" /> : <ImagePlus className="h-5 w-5" />}
      </button>
    </>
  );
}

export function ReferenceList({ refs, disabled }: { refs: References; disabled: boolean }) {
  if (!refs.references.length && !refs.error) return null;
  return (
    <div className="space-y-2">
      {refs.references.length > 0 && (
        <ul className="grid max-h-[30dvh] gap-2 overflow-y-auto sm:grid-cols-2">
          {refs.references.map((ref, i) => (
            <li key={ref.id} className="flex gap-2 rounded-xl bg-white/80 p-2">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={referenceUrl(ref.id)}
                alt={`Ảnh tham chiếu ${i + 1}`}
                className="h-[4.25rem] w-[4.25rem] shrink-0 rounded-lg object-cover"
              />
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex gap-1">
                  <select
                    className="field min-w-0 flex-1 px-2 py-1 text-xs"
                    aria-label={`Vai trò của ảnh ${i + 1}`}
                    value={ref.role}
                    disabled={disabled}
                    onChange={(e) => refs.update(ref.id, { role: e.target.value as ReferenceRole })}
                  >
                    {Object.entries(REFERENCE_ROLES).map(([value, { label }]) => (
                      <option key={value} value={value}>{label}</option>
                    ))}
                  </select>
                  <button
                    type="button"
                    className="icon-btn"
                    aria-label={`Bỏ ảnh ${i + 1}`}
                    disabled={disabled}
                    onClick={() => refs.remove(ref.id)}
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
                <input
                  className="field px-2 py-1 text-xs"
                  aria-label={`Ghi chú cho ảnh ${i + 1}`}
                  placeholder={REFERENCE_ROLES[ref.role].hint}
                  value={ref.note}
                  maxLength={300}
                  disabled={disabled}
                  onChange={(e) => refs.update(ref.id, { note: e.target.value })}
                />
              </div>
            </li>
          ))}
        </ul>
      )}
      {refs.error && (
        <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-900">{refs.error}</p>
      )}
    </div>
  );
}
