import { Check, CircleDashed, Loader2, TriangleAlert } from "lucide-react";
import type { ReactNode } from "react";
import type { ExecutionPlan, RenderScript } from "@/lib/pipelineSchemas";
import type { Stage } from "@/lib/useOrchestrator";
import type { StageId, StageStatus } from "@/types/orchestrate";

const STAGE_LABELS: Record<StageId, string> = {
  script: "Script Farm viết kịch bản",
  detail: "Claude Workshop làm chi tiết",
  blender: "Blender render",
  cmd: "CMD kiểm tra",
  unity: "Unity",
  claudeDesktop: "Claude Desktop",
  mcpCli: "MCP CLI",
};
const STAGE_ICONS: Record<StageStatus, ReactNode> = {
  planned: <CircleDashed className="h-4 w-4 text-stone-500" aria-label="Dự kiến" />,
  running: <Loader2 className="h-4 w-4 animate-spin text-orange-600" aria-label="Đang chạy" />,
  completed: <Check className="h-4 w-4 text-green-700" aria-label="Xong" />,
  error: <TriangleAlert className="h-4 w-4 text-red-600" aria-label="Lỗi" />,
};

/** Các giai đoạn của dây chuyền, theo thứ tự chạy. */
export function StageList({ stages }: { stages: Stage[] }) {
  return (
    <ol className="mt-3 space-y-2 rounded-xl bg-white/80 p-3">
      {stages.map((stage) => (
        <li key={stage.id} className="flex gap-2.5">
          <span className="mt-0.5 shrink-0">{STAGE_ICONS[stage.status]}</span>
          <div className="min-w-0">
            <p className="text-sm font-semibold text-stone-900">{STAGE_LABELS[stage.id]}</p>
            <p className="break-words text-xs leading-relaxed text-stone-600">{stage.message}</p>
          </div>
        </li>
      ))}
    </ol>
  );
}

function Part({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h4 className="text-xs font-bold text-stone-900">{title}</h4>
      <div className="mt-1 space-y-1 text-xs leading-relaxed text-stone-700">{children}</div>
    </section>
  );
}

/** Kịch bản do giai đoạn 1 viết và tóm tắt thông số của giai đoạn 2. */
export function ScriptView({ script, plan }: { script: RenderScript; plan?: ExecutionPlan }) {
  const { subject_breakdown: subject, camera_plan: camera, lighting_plan: light } = script;
  return (
    <details className="mt-3">
      <summary className="cursor-pointer text-sm font-semibold text-stone-800">
        Kịch bản AI: {subject.subject}
      </summary>
      <div className="mt-2 space-y-3 rounded-xl bg-white/80 p-3">
        {plan && (
          <Part title="Thông số cuối">
            <p>{plan.summary}</p>
            <p>
              {plan.parts.length} bộ phận, {plan.materials.length} vật liệu, máy ảnh{" "}
              {Math.round(plan.camera.focal_length_mm)}mm.
            </p>
          </Part>
        )}
        <Part title="Vật thể">
          <p>{subject.proportions}</p>
          <p>{subject.silhouette}</p>
          <ul className="list-disc space-y-0.5 pl-4">
            {subject.parts.map((p, i) => (
              <li key={i}><b>{p.name}</b>: {p.shape}, {p.dimensions}</li>
            ))}
          </ul>
        </Part>
        <Part title="Máy ảnh">
          <p>{camera.focal_length_mm}mm. {camera.framing}. {camera.angle}. {camera.depth_of_field}</p>
        </Part>
        <Part title="Ánh sáng">
          <p>{light.environment_detail}. {light.shadows}</p>
        </Part>
        <Part title="Vật liệu">
          <ul className="space-y-1">
            {script.material_specs.map((m, i) => (
              <li key={i} className="flex items-start gap-2">
                <span
                  className="mt-0.5 h-3.5 w-3.5 shrink-0 rounded border border-stone-900/20"
                  style={{ backgroundColor: /^#[0-9a-f]{6}$/i.test(m.base_color) ? m.base_color : undefined }}
                />
                <span><b>{m.name}</b>: nhám {m.roughness}, kim loại {m.metallic}. {m.normal_bump}</span>
              </li>
            ))}
          </ul>
        </Part>
        <Part title="Các bước dựng">
          <ol className="list-decimal space-y-0.5 pl-4">
            {script.blender_steps.map((s, i) => (
              <li key={i}>{s.operation} ({s.target}): {s.detail}</li>
            ))}
          </ol>
        </Part>
        {script.downstream_tasks.length > 0 && (
          <Part title="Gợi ý việc làm sau">
            <ul className="list-disc space-y-0.5 pl-4">
              {script.downstream_tasks.map((t, i) => <li key={i}>{t.tool}: {t.task}</li>)}
            </ul>
          </Part>
        )}
      </div>
    </details>
  );
}
