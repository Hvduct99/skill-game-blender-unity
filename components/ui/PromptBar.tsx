"use client";

import { ChevronUp, Play, ScrollText, Square } from "lucide-react";
import { useState, type CSSProperties, type FormEvent } from "react";
import type { Job } from "@/lib/useOrchestrator";
import type { QualityPreset, RenderOptions, Resolution, ToolStatus } from "@/types/orchestrate";

const PRESETS: Record<QualityPreset, { label: string; resolution: Resolution; samples: number }> = {
  fast: { label: "Nhanh", resolution: "1080p", samples: 128 },
  balanced: { label: "Cân bằng", resolution: "2k", samples: 256 },
  photoreal: { label: "Chân thực 4K", resolution: "4k", samples: 512 },
};
const RESOLUTIONS: Record<Resolution, string> = {
  "1080p": "1920 x 1080",
  "2k": "2560 x 1440",
  "4k": "3840 x 2160",
};
const SAMPLES = [32, 64, 128, 256, 512, 1024];

interface Props {
  style: CSSProperties;
  job: Job | null;
  blender: ToolStatus | null;
  dryRun: boolean;
  onDryRun: (on: boolean) => void;
  onRun: (prompt: string, options: RenderOptions) => void;
  onStop: () => void;
  onOpenLog: () => void;
}

export function PromptBar({ style, job, blender, dryRun, onDryRun, onRun, onStop, onOpenLog }: Props) {
  const [prompt, setPrompt] = useState("");
  const [expanded, setExpanded] = useState(false);
  const [options, setOptions] = useState<RenderOptions>({
    preset: "fast",
    resolution: "1080p",
    samples: 128,
    denoise: true,
    draco: true,
    inputFile: "",
    showWindow: false,
  });
  const set = (patch: Partial<RenderOptions>) => setOptions((o) => ({ ...o, ...patch }));

  const running = job?.phase === "running";
  const empty = !prompt.trim() && !options.inputFile.trim();

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!running && !empty) onRun(prompt.trim(), options);
  };

  const check = (key: "denoise" | "draco" | "showWindow", label: string) => (
    <label className="flex cursor-pointer items-center gap-2 text-sm text-stone-800">
      <input
        type="checkbox"
        className="h-4 w-4 accent-red-600"
        checked={options[key]}
        onChange={(e) => set({ [key]: e.target.checked })}
      />
      {label}
    </label>
  );

  return (
    <form
      onSubmit={submit}
      aria-label="Chạy Blender"
      style={style}
      className="glass absolute bottom-2 z-20 mx-auto max-w-3xl overflow-hidden transition-[left,right] duration-300 md:bottom-4"
    >
      {running && (
        <div className="h-1 bg-orange-100" role="progressbar" aria-valuenow={job.percent} aria-label="Tiến độ">
          <div className="h-full bg-red-600 transition-[width] duration-500" style={{ width: `${job.percent}%` }} />
        </div>
      )}

      {expanded && (
        <div className="grid max-h-[45dvh] gap-3 overflow-y-auto border-b border-orange-900/10 p-3 sm:grid-cols-2">
          <div>
            <label className="label" htmlFor="render-resolution">Độ phân giải</label>
            <select
              id="render-resolution"
              className="field"
              value={options.resolution}
              onChange={(e) => set({ resolution: e.target.value as Resolution })}
            >
              {Object.entries(RESOLUTIONS).map(([value, label]) => (
                <option key={value} value={value}>{label}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="label" htmlFor="render-samples">Số mẫu (càng cao càng mịn, càng lâu)</label>
            <select
              id="render-samples"
              className="field"
              value={options.samples}
              onChange={(e) => set({ samples: Number(e.target.value) })}
            >
              {SAMPLES.map((n) => (
                <option key={n} value={n}>{n}</option>
              ))}
            </select>
          </div>
          <div className="sm:col-span-2">
            <label className="label" htmlFor="render-input">File gốc trên máy (bỏ trống để dựng từ prompt)</label>
            <input
              id="render-input"
              className="field"
              value={options.inputFile}
              placeholder="C:\MoHinh\xe.blend, hoặc .glb .gltf .fbx .obj"
              onChange={(e) => set({ inputFile: e.target.value })}
            />
          </div>
          <div className="flex flex-wrap gap-x-5 gap-y-2 sm:col-span-2">
            {check("denoise", "Khử nhiễu")}
            {check("draco", "Nén .glb (Draco)")}
            {check("showWindow", "Mở cửa sổ Blender")}
          </div>
          <p className="text-xs leading-relaxed text-stone-600 sm:col-span-2">
            Prompt được hiểu bằng từ khoá. Vật thể: cốc, chai, nhà, cây, robot, pha lê, quả cầu. Kèm màu,
            chất liệu (gốm, gỗ, kim loại, thuỷ tinh, vàng kim) và ánh sáng (studio, ngoài trời, hoàng
            hôn, ban đêm).
          </p>
        </div>
      )}

      <div className="space-y-2 p-2.5">
        <div className="flex gap-2">
          <input
            className="field min-w-0 flex-1 py-2.5"
            value={prompt}
            maxLength={500}
            aria-label="Mô tả vật thể cần render"
            placeholder="Ví dụ: cốc cà phê gốm đỏ trong studio"
            onChange={(e) => setPrompt(e.target.value)}
          />
          {/* key khác nhau để React không tái dùng một nút: nếu không, bấm Dừng sẽ gửi lại form. */}
          {running ? (
            <button key="stop" type="button" className="btn-soft shrink-0" onClick={onStop}>
              <Square className="h-4 w-4" /> Dừng
            </button>
          ) : (
            <button key="run" type="submit" className="btn-primary shrink-0" disabled={empty}>
              <Play className="h-4 w-4" />
              {dryRun ? "Xem lệnh" : (
                <span>Chạy<span className="hidden sm:inline"> trong Blender</span></span>
              )}
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <div role="group" aria-label="Chất lượng" className="flex gap-1">
            {(Object.keys(PRESETS) as QualityPreset[]).map((key) => (
              <button
                key={key}
                type="button"
                aria-pressed={options.preset === key}
                onClick={() => set({ preset: key, resolution: PRESETS[key].resolution, samples: PRESETS[key].samples })}
                className={`whitespace-nowrap rounded-full px-3 py-1 text-xs font-semibold transition-colors ${
                  options.preset === key
                    ? "bg-red-600 text-white"
                    : "bg-stone-900/5 text-stone-700 hover:bg-orange-100"
                }`}
              >
                {PRESETS[key].label}
              </button>
            ))}
          </div>
          <button
            type="button"
            aria-expanded={expanded}
            onClick={() => setExpanded((v) => !v)}
            className="flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold text-stone-700 hover:bg-orange-100"
          >
            Tuỳ chọn
            <ChevronUp className={`h-3.5 w-3.5 transition-transform ${expanded ? "rotate-180" : ""}`} />
          </button>

          <span className="flex-1" />
          <button
            type="button"
            onClick={onOpenLog}
            className="flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold text-stone-700 hover:bg-orange-100"
          >
            <ScrollText className="h-3.5 w-3.5" /> Nhật ký
          </button>
          <label className="flex cursor-pointer items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold text-stone-700 hover:bg-orange-100">
            <input
              type="checkbox"
              className="h-3.5 w-3.5 accent-red-600"
              checked={dryRun}
              onChange={(e) => onDryRun(e.target.checked)}
            />
            Chạy thử
          </label>
        </div>

        {blender && !blender.ready && (
          <p className="rounded-lg bg-red-50 px-3 py-2 text-xs leading-relaxed text-red-900">
            {blender.detail} Trong lúc đó chỉ xem được lệnh ở chế độ Chạy thử.
          </p>
        )}
      </div>
    </form>
  );
}
