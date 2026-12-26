"use client";

import { Box, Columns2, ExternalLink, ImageOff } from "lucide-react";
import { useEffect, useState } from "react";
import type { Job } from "@/lib/useOrchestrator";
import type { RenderResult } from "@/types/orchestrate";
import { CopyButton } from "./CopyButton";
import { Dock } from "./Dock";
import { ScriptView, StageList } from "./ScriptView";

const SUBJECTS: Record<string, string> = {
  cup: "cốc", bottle: "chai", house: "nhà", tree: "cây", robot: "robot", crystal: "pha lê", ball: "quả cầu",
};
const PHASES: Record<Job["phase"], string> = { running: "Đang chạy", done: "Xong", error: "Có lỗi" };

const formatTime = (seconds: number) =>
  seconds < 60 ? `${Math.round(seconds)} giây` : `${Math.floor(seconds / 60)} phút ${Math.round(seconds % 60)} giây`;
const formatSize = (bytes: number) =>
  bytes < 1e6 ? `${Math.round(bytes / 1000)} KB` : `${(bytes / 1e6).toFixed(1)} MB`;

function useElapsed(job: Job | null) {
  const [now, setNow] = useState(() => Date.now());
  const running = job?.phase === "running";
  useEffect(() => {
    if (!running) return;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [running]);
  return job ? Math.max(0, ((job.finishedAt ?? now) - job.startedAt) / 1000) : 0;
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-4 py-1.5 text-sm">
      <dt className="shrink-0 text-stone-600">{label}</dt>
      <dd className="min-w-0 break-words text-right font-medium text-stone-900">{value}</dd>
    </div>
  );
}

interface Props {
  job: Job | null;
  latest: RenderResult | null;
  onOpenModel: (result: RenderResult) => void;
  /** Có khi lượt này hoặc ảnh mới nhất dùng ảnh tham chiếu. */
  onCompare?: () => void;
  onClose: () => void;
}

export function LogDrawer({ job, latest, onOpenModel, onCompare, onClose }: Props) {
  const elapsed = useElapsed(job);
  const missed = job?.understood && !job.understood.recognized;

  return (
    <Dock title="Nhật ký chạy" wide onClose={onClose}>
      <div className="flex flex-col">
      {job && (
        <section aria-live="polite">
          <div className="flex items-baseline justify-between gap-3">
            <h3 className={`text-sm font-bold ${job.phase === "error" ? "text-red-700" : "text-stone-900"}`}>
              {PHASES[job.phase]}
              {job.dryRun && " (chạy thử)"}
            </h3>
            {!job.dryRun && <span className="text-xs tabular-nums text-stone-600">{formatTime(elapsed)}</span>}
          </div>
          {!job.dryRun && job.phase !== "error" && job.tool === "blender" && (
            <div className="mt-2 h-2 overflow-hidden rounded-full bg-orange-100">
              <div className="h-full rounded-full bg-red-600 transition-[width] duration-500" style={{ width: `${job.percent}%` }} />
            </div>
          )}
          <p className={`mt-2 break-words text-sm ${job.phase === "error" ? "rounded-lg bg-red-50 p-3 text-red-900" : "text-stone-700"}`}>
            {job.message}
          </p>
          {job.stages.length > 0 && <StageList stages={job.stages} />}
          {job.phase === "running" && onCompare && (
            <button type="button" className="btn-soft mt-3 w-full" onClick={onCompare}>
              <Columns2 className="h-4 w-4" /> Mở khung so sánh với ảnh mẫu
            </button>
          )}
          {job.script && <ScriptView script={job.script} plan={job.plan} />}
          {missed && (
            <p className="mt-2 rounded-lg bg-orange-50 p-3 text-sm text-orange-900">
              Prompt không có vật thể nào script biết dựng, nên kết quả là quả cầu mẫu. Mở phần Tuỳ chọn
              để xem danh sách từ khoá.
            </p>
          )}

          {(job.device || job.understood?.recognized) && (
            <dl className="mt-3 divide-y divide-orange-900/10 rounded-xl bg-white/80 px-3 py-1">
              {job.understood?.recognized && (
                <Row label="Hiểu prompt là" value={job.understood.subjects.map((s) => SUBJECTS[s] ?? s).join(", ")} />
              )}
              {job.device && <Row label="Cycles" value={job.device} />}
              {job.denoiser && <Row label="Khử nhiễu" value={job.denoiser} />}
              {job.width && <Row label="Ảnh" value={`${job.width} x ${job.height}, ${job.samples} mẫu`} />}
              {job.result && <Row label="Thời gian render" value={formatTime(job.result.renderSeconds)} />}
            </dl>
          )}

          {job.command && (
            <div className="mt-4">
              <h4 className="label">Lệnh đã dùng</h4>
              <pre className="max-h-40 overflow-auto whitespace-pre-wrap break-all rounded-xl bg-stone-900 p-3 font-mono text-xs leading-relaxed text-orange-100">
                {job.command}
              </pre>
              <CopyButton text={job.command} label="Copy lệnh" className="btn-soft mt-2 w-full" />
            </div>
          )}
          {job.lines.length > 0 && (
            <details className="mt-3" open={job.tool !== "blender"}>
              <summary className="cursor-pointer text-sm font-semibold text-stone-800">
                Dòng chi tiết ({job.lines.length})
              </summary>
              <pre className="mt-2 max-h-56 overflow-auto whitespace-pre-wrap break-words rounded-xl bg-stone-900 p-3 font-mono text-[11px] leading-relaxed text-stone-200">
                {job.lines.join("\n")}
              </pre>
            </details>
          )}
        </section>
      )}

      <section
        className={
          // Vừa render xong thì ảnh lên đầu, còn lại thì nhật ký lên đầu.
          job?.result
            ? "order-first mb-4 border-b border-orange-900/10 pb-4"
            : job
              ? "mt-5 border-t border-orange-900/10 pt-4"
              : ""
        }
      >
        <h3 className="mb-2 text-sm font-bold text-stone-900">Ảnh mới nhất</h3>
        {latest ? (
          <>
            <a href={`/renders/${latest.name}.png`} target="_blank" rel="noreferrer" className="block overflow-hidden rounded-xl">
              {/* Ảnh sinh lúc chạy nên không dùng next/image. */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={`/renders/${latest.name}-preview.jpg`}
                alt={latest.prompt || "Ảnh render mới nhất"}
                className="aspect-video w-full object-cover"
              />
            </a>
            <p className="mt-2 break-words text-sm font-medium text-stone-900">{latest.prompt || latest.input}</p>
            <p className="text-xs text-stone-600">
              {latest.width} x {latest.height}, {latest.samples} mẫu, render {formatTime(latest.renderSeconds)}
            </p>
            <div className="mt-3 grid grid-cols-2 gap-2">
              <a href={`/renders/${latest.name}.png`} target="_blank" rel="noreferrer" className="btn-primary">
                <ExternalLink className="h-4 w-4" /> Ảnh ({formatSize(latest.pngBytes)})
              </a>
              <button type="button" className="btn-soft" onClick={() => onOpenModel(latest)}>
                <Box className="h-4 w-4" /> Mô hình ({formatSize(latest.glbBytes)})
              </button>
            </div>
            {onCompare && job?.phase !== "running" && (
              <button type="button" className="btn-soft mt-2 w-full" onClick={onCompare}>
                <Columns2 className="h-4 w-4" /> So sánh với ảnh mẫu
              </button>
            )}
            <a
              href={`/renders/${latest.name}.blend`}
              download
              className="mt-2 block text-center text-sm font-semibold text-red-700 underline decoration-red-300 underline-offset-2 hover:decoration-red-700"
            >
              Tải file .blend để sửa tiếp
            </a>
          </>
        ) : (
          <p className="flex items-center gap-2 text-sm text-stone-600">
            <ImageOff className="h-4 w-4" /> Chưa có ảnh nào. Gõ mô tả ở thanh dưới rồi bấm Chạy.
          </p>
        )}
      </section>
      </div>
    </Dock>
  );
}
