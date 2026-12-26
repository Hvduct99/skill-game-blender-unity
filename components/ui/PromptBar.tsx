"use client";

import { ChevronUp, KeyRound, Play, ScrollText, Square } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type FormEvent } from "react";
import { PROVIDER_IDS, PROVIDERS, type KeyProfile, type ProviderId } from "@/lib/providers";
import type { Job } from "@/lib/useOrchestrator";
import type { References } from "@/lib/useReferences";
import type {
  DownstreamTool,
  OrchestrateStatus,
  QualityPreset,
  RenderOptions,
  Resolution,
} from "@/types/orchestrate";
import { AddReference, ReferenceList } from "./ReferenceTray";

const PRESETS: Record<QualityPreset, { label: string; resolution: Resolution; samples: number }> = {
  fast: { label: "Preview", resolution: "1080p", samples: 128 },
  balanced: { label: "High", resolution: "2k", samples: 256 },
  photoreal: { label: "Photoreal 4K", resolution: "4k", samples: 512 },
};
const RESOLUTIONS: Record<Resolution, string> = {
  "1080p": "1920 x 1080",
  "2k": "2560 x 1440",
  "4k": "3840 x 2160",
};
const SAMPLES = [32, 64, 128, 256, 512, 1024];
const DOWNSTREAM: Record<DownstreamTool, string> = {
  cmd: "Liệt kê file .glb (CMD)",
  unity: "Mở Unity",
  claudeDesktop: "Mở Claude Desktop",
  mcpCli: "Chạy MCP CLI",
};

/** "ai" qua hai giai đoạn AI, "keyword" thì script tự dò từ khoá, không cần key. */
export type BuildMode = "ai" | "keyword";

export interface RunInput {
  mode: BuildMode;
  prompt: string;
  options: RenderOptions;
  provider?: ProviderId;
  downstream: DownstreamTool[];
}

interface Props {
  style: CSSProperties;
  job: Job | null;
  status: OrchestrateStatus | null;
  /** null khi chưa tải xong danh sách. */
  keys: KeyProfile[] | null;
  refs: References;
  dryRun: boolean;
  onDryRun: (on: boolean) => void;
  onRun: (input: RunInput) => void;
  onStop: () => void;
  onOpenLog: () => void;
  onOpenKeys: () => void;
  /** Báo chiều cao để cảnh 3D chừa đúng chỗ. */
  onHeight: (pixels: number) => void;
}

const pill = (on: boolean) =>
  `whitespace-nowrap rounded-full px-3 py-1 text-xs font-semibold transition-colors ${
    on ? "bg-red-600 text-white" : "bg-stone-900/5 text-stone-700 hover:bg-orange-100"
  }`;
const quiet =
  "flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold text-stone-700 hover:bg-orange-100";

export function PromptBar(props: Props) {
  const { style, job, status, keys, refs, dryRun, onHeight } = props;
  const [prompt, setPrompt] = useState("");
  const [expanded, setExpanded] = useState(false);
  const [modeChoice, setMode] = useState<BuildMode | null>(null);
  const [provider, setProvider] = useState<ProviderId | "">("");
  const [downstream, setDownstream] = useState<DownstreamTool[]>([]);
  const [dragging, setDragging] = useState(false);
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

  const hasKeys = !!keys?.length;
  // Có key hoặc đã thêm ảnh thì mặc định đi qua AI, vì chế độ từ khoá không xem được ảnh.
  const mode = modeChoice ?? (hasKeys || refs.references.length ? "ai" : "keyword");
  const ai = mode === "ai";
  const running = job?.phase === "running";
  const empty = !prompt.trim() && !(ai ? refs.references.length : options.inputFile.trim());
  const missingKeys = ai && keys !== null && !hasKeys;
  const blender = status?.tools.blender;
  const ready = (Object.keys(DOWNSTREAM) as DownstreamTool[]).filter((tool) => status?.tools[tool].ready);
  const owned = PROVIDER_IDS.filter((id) => keys?.some((k) => k.provider === id));

  const form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    const observer = new ResizeObserver(() => onHeight(form.current?.offsetHeight ?? 0));
    observer.observe(form.current!);
    return () => observer.disconnect();
  }, [onHeight]);

  // Ô nhập cao dần theo chữ, tối đa khoảng 4 dòng.
  const box = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const el = box.current!;
    const fit = () => {
      el.style.height = "auto";
      el.style.height = `${Math.min(el.scrollHeight + 2, 112)}px`;
    };
    fit();
    // Bề ngang đổi (xoay điện thoại, mở bảng bên) thì số dòng cũng đổi.
    const observer = new ResizeObserver(fit);
    observer.observe(el);
    return () => observer.disconnect();
  }, [prompt, mode]);

  const blocked = empty || refs.uploading || (missingKeys && !dryRun);
  const submit = (e?: FormEvent) => {
    e?.preventDefault();
    if (running || blocked) return;
    props.onRun({
      mode,
      prompt: prompt.trim(),
      options,
      provider: owned.includes(provider as ProviderId) ? (provider as ProviderId) : undefined,
      downstream: downstream.filter((tool) => ready.includes(tool)),
    });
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
      ref={form}
      onSubmit={submit}
      aria-label="Chạy Blender"
      style={style}
      onDragOver={(e) => {
        if (running || !e.dataTransfer.types.includes("Files")) return;
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragging(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setDragging(false);
        if (!running) void refs.add([...e.dataTransfer.files]);
      }}
      className={`glass absolute bottom-2 z-20 mx-auto max-w-3xl overflow-hidden transition-[left,right] duration-300 md:bottom-4 ${
        dragging ? "ring-2 ring-red-600" : ""
      }`}
    >
      {running && (
        <div className="h-1 bg-orange-100" role="progressbar" aria-valuenow={job.percent} aria-label="Tiến độ">
          <div className="h-full bg-red-600 transition-[width] duration-500" style={{ width: `${job.percent}%` }} />
        </div>
      )}

      {expanded && (
        <div className="grid max-h-[40dvh] gap-3 overflow-y-auto border-b border-orange-900/10 p-3 sm:grid-cols-2">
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
          {ai ? (
            <div className="sm:col-span-2">
              <label className="label" htmlFor="planner">Viết kịch bản bằng</label>
              <select
                id="planner"
                className="field"
                value={provider}
                onChange={(e) => setProvider(e.target.value as ProviderId | "")}
              >
                <option value="">Theo vai trò trong Kho API key</option>
                {owned.map((id) => (
                  <option key={id} value={id}>{PROVIDERS[id].label}</option>
                ))}
              </select>
            </div>
          ) : (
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
          )}
          <div className="flex flex-wrap gap-x-5 gap-y-2 sm:col-span-2">
            {check("denoise", "Khử nhiễu")}
            {check("draco", "Nén .glb (Draco)")}
            {check("showWindow", "Mở cửa sổ Blender")}
          </div>
          {ai && ready.length > 0 && (
            <fieldset className="sm:col-span-2">
              <legend className="label">Render xong thì làm tiếp</legend>
              <div className="flex flex-wrap gap-x-5 gap-y-2">
                {ready.map((tool) => (
                  <label key={tool} className="flex cursor-pointer items-center gap-2 text-sm text-stone-800">
                    <input
                      type="checkbox"
                      className="h-4 w-4 accent-red-600"
                      checked={downstream.includes(tool)}
                      onChange={(e) =>
                        setDownstream((all) => (e.target.checked ? [...all, tool] : all.filter((t) => t !== tool)))
                      }
                    />
                    {DOWNSTREAM[tool]}
                  </label>
                ))}
              </div>
            </fieldset>
          )}
          <p className="text-xs leading-relaxed text-stone-600 sm:col-span-2">
            {ai
              ? "Mô tả và ảnh tham chiếu được gửi tới các hãng AI có key trong kho. Mỗi lần chạy thật có thể tốn tiền."
              : "Prompt được hiểu bằng từ khoá. Vật thể: cốc, chai, nhà, cây, robot, pha lê, quả cầu. Kèm màu, chất liệu (gốm, gỗ, kim loại, thuỷ tinh, vàng kim) và ánh sáng (studio, ngoài trời, hoàng hôn, ban đêm)."}
          </p>
        </div>
      )}

      <div className="space-y-2 p-2.5">
        <ReferenceList refs={refs} disabled={running} />
        <div className="flex flex-wrap items-end justify-between gap-2 sm:flex-nowrap">
          <div className="flex h-11"><AddReference refs={refs} disabled={running} /></div>
          <textarea
            ref={box}
            rows={1}
            className="field order-first min-h-11 w-full min-w-0 resize-none py-2.5 sm:order-none sm:w-auto sm:flex-1"
            value={prompt}
            maxLength={ai ? 2000 : 500}
            aria-label="Mô tả vật thể cần render"
            placeholder={ai ? "Ví dụ: ghế đẩu gỗ sồi chân thép, giống ảnh mẫu" : "Ví dụ: cốc cà phê gốm đỏ trong studio"}
            onChange={(e) => setPrompt(e.target.value)}
            onKeyDown={(e) => {
              // isComposing: đang gõ dấu bằng bộ gõ tiếng Việt thì Enter là để chốt chữ.
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                submit();
              }
            }}
          />
          {/* key khác nhau để React không tái dùng một nút: nếu không, bấm Dừng sẽ gửi lại form. */}
          {running ? (
            <button key="stop" type="button" className="btn-soft h-11 shrink-0" onClick={props.onStop}>
              <Square className="h-4 w-4" /> Dừng
            </button>
          ) : (
            <button key="run" type="submit" className="btn-primary h-11 shrink-0" disabled={blocked}>
              <Play className="h-4 w-4" /> {dryRun ? "Xem trước" : "Chạy"}
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1">
          <div role="group" aria-label="Cách dựng" className="flex gap-1 border-orange-900/15 pr-2 sm:border-r">
            <button type="button" aria-pressed={ai} onClick={() => setMode("ai")} className={pill(ai)}>
              AI 2 bước
            </button>
            <button type="button" aria-pressed={!ai} onClick={() => setMode("keyword")} className={pill(!ai)}>
              Từ khoá
            </button>
          </div>
          <div role="group" aria-label="Chất lượng" className="flex gap-1">
            {(Object.keys(PRESETS) as QualityPreset[]).map((key) => (
              <button
                key={key}
                type="button"
                aria-pressed={options.preset === key}
                onClick={() => set({ preset: key, resolution: PRESETS[key].resolution, samples: PRESETS[key].samples })}
                className={pill(options.preset === key)}
              >
                {PRESETS[key].label}
              </button>
            ))}
          </div>
          <button type="button" aria-expanded={expanded} onClick={() => setExpanded((v) => !v)} className={quiet}>
            Tuỳ chọn
            <ChevronUp className={`h-3.5 w-3.5 transition-transform ${expanded ? "rotate-180" : ""}`} />
          </button>
          <div className="ml-auto flex">
            <button type="button" onClick={props.onOpenLog} className={quiet}>
              <ScrollText className="h-3.5 w-3.5" /> Nhật ký
            </button>
            <label className={`cursor-pointer ${quiet}`}>
              <input
                type="checkbox"
                className="h-3.5 w-3.5 accent-red-600"
                checked={dryRun}
                onChange={(e) => props.onDryRun(e.target.checked)}
              />
              Chạy thử
            </label>
          </div>
        </div>

        {missingKeys && (
          <div className="flex items-center gap-2 rounded-lg bg-orange-50 px-3 py-2 text-xs leading-relaxed text-orange-900">
            <span className="flex-1">Chế độ AI cần ít nhất một API key.</span>
            <button type="button" className="btn-primary shrink-0 py-1 text-xs" onClick={props.onOpenKeys}>
              <KeyRound className="h-3.5 w-3.5" /> Thêm key
            </button>
          </div>
        )}
        {!ai && refs.references.length > 0 && (
          <p className="rounded-lg bg-orange-50 px-3 py-2 text-xs text-orange-900">
            Chế độ Từ khoá không xem ảnh tham chiếu. Chọn AI 2 bước để dùng ảnh.
          </p>
        )}
        {blender && !blender.ready && (
          <p className="rounded-lg bg-red-50 px-3 py-2 text-xs leading-relaxed text-red-900">
            {blender.detail} Trong lúc đó chỉ xem trước được ở chế độ Chạy thử.
          </p>
        )}
      </div>
    </form>
  );
}
