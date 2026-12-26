"use client";

import { Columns2, Loader2, SplitSquareHorizontal, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { referenceUrl } from "@/lib/useReferences";
import type { ReferenceImage, RenderResult } from "@/types/orchestrate";
import { REFERENCE_ROLES } from "./ReferenceTray";

interface Props {
  references: ReferenceImage[];
  /** null khi ảnh render chưa xong. */
  result: RenderResult | null;
  /** Tiến độ khi đang chạy, để mở khung này trong lúc chờ. */
  progress: { percent: number; message: string } | null;
  onClose: () => void;
}

/** So sánh ảnh tham chiếu (trước) với ảnh Blender (sau). */
export function CompareViewer({ references, result, progress, onClose }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [index, setIndex] = useState(0);
  const [split, setSplit] = useState(false);
  const [position, setPosition] = useState(50);
  const [broken, setBroken] = useState<string[]>([]);
  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  const reference = references[Math.min(index, references.length - 1)];
  const { label } = REFERENCE_ROLES[reference.role];
  const overlay = split && result;

  /* eslint-disable @next/next/no-img-element */
  const before = broken.includes(reference.id) ? (
    <p className="grid h-full place-items-center p-4 text-center text-sm text-stone-300">Ảnh này đã bị xoá khỏi máy.</p>
  ) : (
    <img
      src={referenceUrl(reference.id)}
      alt={`Ảnh tham chiếu: ${label}`}
      onError={() => setBroken((all) => [...all, reference.id])}
      className="h-full w-full object-contain"
    />
  );
  const after = result ? (
    <img src={`/renders/${result.name}-preview.jpg`} alt="Ảnh Blender" className="h-full w-full object-contain" />
  ) : (
    <div className="grid h-full place-items-center p-4 text-center text-sm text-stone-200">
      {progress ? (
        <div>
          <Loader2 className="mx-auto h-6 w-6 animate-spin text-orange-400" />
          <p className="mt-2 text-2xl font-bold tabular-nums text-white">{progress.percent}%</p>
          <p className="mt-1">{progress.message}</p>
        </div>
      ) : (
        <p>Lượt này chưa có ảnh render.</p>
      )}
    </div>
  );
  /* eslint-enable @next/next/no-img-element */
  const tag = "absolute top-2 rounded-full px-2.5 py-0.5 text-xs font-semibold text-white";

  return (
    <dialog
      ref={dialog}
      aria-label="So sánh ảnh tham chiếu và ảnh render"
      onClose={onClose}
      className="m-auto max-h-[calc(100dvh-1rem)] w-[min(76rem,calc(100vw-1rem))] max-w-none overflow-hidden rounded-2xl bg-[#FFF3E4] p-0 backdrop:bg-stone-900/50"
    >
      <header className="flex items-center gap-2 border-b border-orange-900/10 bg-white/80 py-2 pl-4 pr-2">
        <h2 className="min-w-0 flex-1 truncate text-sm font-bold text-stone-900">Ảnh mẫu và ảnh Blender</h2>
        {result && (
          <button type="button" className="btn-soft py-1.5 text-xs" onClick={() => setSplit((v) => !v)}>
            {split ? <Columns2 className="h-4 w-4" /> : <SplitSquareHorizontal className="h-4 w-4" />}
            {split ? "Đặt cạnh nhau" : "Chồng lên nhau"}
          </button>
        )}
        <button type="button" className="icon-btn" aria-label="Đóng" onClick={() => dialog.current?.close()}>
          <X className="h-4 w-4" />
        </button>
      </header>
      <div className="max-h-[calc(100dvh-4.5rem)] space-y-3 overflow-y-auto p-3">
        {overlay ? (
          <div className="relative mx-auto aspect-video max-h-[70dvh] overflow-hidden rounded-xl bg-stone-900">
            {before}
            <div className="absolute inset-0 bg-stone-900" style={{ clipPath: `inset(0 0 0 ${position}%)` }}>
              {after}
            </div>
            <span className="pointer-events-none absolute inset-y-0 w-0.5 bg-white" style={{ left: `${position}%` }} />
            <span className={`${tag} left-2 bg-orange-700`}>Mẫu</span>
            <span className={`${tag} right-2 bg-red-600`}>Blender</span>
            <input
              type="range"
              min={0}
              max={100}
              value={position}
              aria-label="Vị trí đường chia"
              onChange={(e) => setPosition(Number(e.target.value))}
              className="absolute inset-x-3 bottom-3 accent-red-600"
            />
          </div>
        ) : (
          <div className="grid gap-3 md:grid-cols-2">
            <div className="relative aspect-video overflow-hidden rounded-xl bg-stone-900">
              {before}
              <span className={`${tag} left-2 bg-orange-700`}>Mẫu: {label}</span>
            </div>
            <div className="relative aspect-video overflow-hidden rounded-xl bg-stone-900" aria-live="polite">
              {after}
              <span className={`${tag} left-2 bg-red-600`}>Blender</span>
            </div>
          </div>
        )}
        {reference.note && <p className="break-words text-sm text-stone-700">Ghi chú: {reference.note}</p>}
        {references.length > 1 && (
          <div role="group" aria-label="Chọn ảnh mẫu" className="flex flex-wrap gap-2">
            {references.map((ref, i) => (
              <button
                key={ref.id}
                type="button"
                aria-pressed={ref === reference}
                aria-label={`Ảnh mẫu ${i + 1}: ${REFERENCE_ROLES[ref.role].label}`}
                onClick={() => setIndex(i)}
                className={`overflow-hidden rounded-lg border-2 ${ref === reference ? "border-red-600" : "border-transparent"}`}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={referenceUrl(ref.id)} alt="" className="h-14 w-20 object-cover" />
              </button>
            ))}
          </div>
        )}
      </div>
    </dialog>
  );
}
