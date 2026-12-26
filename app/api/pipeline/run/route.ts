import { mkdir, writeFile } from "node:fs/promises";
import { executionPlanSchema, renderScriptSchema } from "@/lib/pipelineSchemas";
import { chainFor, PROVIDER_IDS, PROVIDERS } from "@/lib/providers";
import {
  buildCommand,
  formatCommand,
  newRenderName,
  scriptFilesFor,
  toolStatuses,
} from "@/lib/server/commands";
import { badRequest, forbidden, isLocal, oneOf, SetupError } from "@/lib/server/guard";
import { readKeys, type StoredKey } from "@/lib/server/keyStore";
import { askWithFallback, ProviderError, type JsonRequest } from "@/lib/server/llm";
import {
  EXECUTOR_SYSTEM,
  executorRequest,
  PLANNER_SYSTEM,
  plannerRequest,
  referenceParts,
} from "@/lib/server/prompts";
import { RENDER_DIR } from "@/lib/server/renders";
import {
  acquireJob,
  busy,
  cleanPrompt,
  eventStream,
  parseOptions,
  runCommand,
  RunError,
  type Send,
} from "@/lib/server/runner";
import { MAX_REFERENCES, uploadPath } from "@/lib/server/uploads";
import type { DownstreamTool, PipelineRequest, ReferenceImage, StageId } from "@/types/orchestrate";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const REFERENCE_ROLES = ["geometry_shape", "material_texture", "lighting_mood", "camera_angle"] as const;
const DOWNSTREAM = ["cmd", "unity", "claudeDesktop", "mcpCli"] as const;
/** Phần thanh tiến độ của từng giai đoạn. */
const PERCENT = { script: 3, detail: 12, blender: 25, downstream: 97 };

function parseRequest(body: any): PipelineRequest {
  const raw: any[] = Array.isArray(body?.references) ? body.references : [];
  if (raw.length > MAX_REFERENCES) throw new SetupError(`Tối đa ${MAX_REFERENCES} ảnh tham chiếu.`);
  const references = raw.map((ref): ReferenceImage => {
    uploadPath(ref?.id);
    return { id: ref.id, role: oneOf(ref.role, REFERENCE_ROLES), note: cleanPrompt(ref.note, 300) };
  });
  const prompt = cleanPrompt(body.prompt, 2000);
  if (!prompt && !references.length) throw new SetupError("Gõ mô tả hoặc thêm ảnh tham chiếu.");
  const downstream = (Array.isArray(body.downstream) ? body.downstream : []).map((t: unknown) =>
    oneOf(t, DOWNSTREAM),
  );
  return {
    prompt,
    references,
    provider: body.provider ? oneOf(body.provider, PROVIDER_IDS) : undefined,
    dryRun: body.dryRun !== false,
    options: { ...parseOptions(body.options), inputFile: "" },
    downstream: DOWNSTREAM.filter((tool) => downstream.includes(tool)),
  };
}

const who = (key: StoredKey) => `${PROVIDERS[key.provider].label} (${key.model})`;
const asks = (chain: StoredKey[]) => (chain.length ? `Hỏi ${chain.map(who).join(", rồi ")}` : "Chưa có key nào");

/** Chạy thử: chỉ kể lại sẽ làm gì. Không gọi AI (tốn tiền, gửi ảnh ra ngoài) và không mở chương trình. */
function preview(job: PipelineRequest, planners: StoredKey[], executors: StoredKey[], send: Send) {
  const files = scriptFilesFor(newRenderName());
  const images = job.references.length ? `, gửi kèm ${job.references.length} ảnh` : "";
  send({ type: "stage", stage: "script", status: "planned", message: `${asks(planners)}${images}` });
  send({ type: "stage", stage: "detail", status: "planned", message: `${asks(executors)}${images}` });
  const command = buildCommand({ tool: "blender", prompt: job.prompt, dryRun: true, options: job.options }, files);
  send({ type: "stage", stage: "blender", status: "planned", message: "Dựng cảnh và render bằng Cycles" });
  for (const tool of job.downstream) {
    const next = buildCommand({ tool, prompt: job.prompt, dryRun: true });
    send({ type: "stage", stage: tool, status: "planned", message: formatCommand(next) });
  }
  send({ type: "command", command: formatCommand(command), dryRun: true });
  send({ type: "done", message: "Chạy thử: chưa gọi AI, chưa mở chương trình nào." });
}

async function run(
  job: PipelineRequest,
  planners: StoredKey[],
  executors: StoredKey[],
  send: Send,
  signal: AbortSignal,
) {
  const files = scriptFilesFor(newRenderName());
  const images = await referenceParts(job.references);

  const ask = async <T>(
    stage: "script" | "detail",
    verb: string,
    chain: StoredKey[],
    request: JsonRequest<T>,
  ): Promise<T> => {
    let current = chain[0];
    try {
      const answer = await askWithFallback(
        chain,
        request,
        signal,
        (line) => send({ type: "log", line }),
        (key) => {
          current = key;
          const message = `${who(key)} đang ${verb}`;
          send({ type: "stage", stage, status: "running", message });
          send({ type: "progress", step: stage, percent: PERCENT[stage], message });
        },
      );
      send({ type: "stage", stage, status: "completed", message: who(current) });
      return answer;
    } catch (error) {
      if (!(error instanceof ProviderError)) throw error;
      send({ type: "stage", stage, status: "error", message: error.message });
      throw new RunError(error.message);
    }
  };

  const script = await ask("script", "viết kịch bản", planners, {
    system: PLANNER_SYSTEM,
    content: [...images, plannerRequest(job.prompt)],
    schema: renderScriptSchema,
    schemaName: "render_script",
  });
  send({ type: "script", script });

  const plan = await ask("detail", "tính thông số cho Blender", executors, {
    system: EXECUTOR_SYSTEM,
    content: [...images, executorRequest(job.prompt, script)],
    schema: executionPlanSchema,
    schemaName: "execution_plan",
  });
  if (!plan.parts.length) throw new RunError("AI không đưa ra bộ phận nào để dựng. Mô tả vật thể rõ hơn rồi chạy lại.");
  send({ type: "plan", plan });

  await mkdir(RENDER_DIR, { recursive: true });
  await Promise.all([
    writeFile(files.scriptJson, JSON.stringify({ prompt: job.prompt, script, plan }, null, 2)),
    writeFile(
      files.refsJson,
      JSON.stringify(
        { references: job.references.map((r, i) => ({ ...r, alias: `ref_${i + 1}`, path: uploadPath(r.id) })) },
        null,
        2,
      ),
    ),
  ]);

  // Từ đây dùng chung đường chạy với /api/orchestrate.
  const inStage = async (stage: StageId, message: string, work: () => Promise<void>) => {
    send({ type: "stage", stage, status: "running", message });
    try {
      await work();
      send({ type: "stage", stage, status: "completed", message });
    } catch (error) {
      const known = error instanceof RunError || error instanceof SetupError;
      send({ type: "stage", stage, status: "error", message: known ? error.message : "Có lỗi" });
      throw error;
    }
  };

  let result: Awaited<ReturnType<typeof runCommand>>;
  await inStage("blender", "Dựng cảnh và render bằng Cycles", async () => {
    const request = { tool: "blender", prompt: job.prompt, dryRun: false, options: job.options } as const;
    const command = buildCommand(request, files);
    send({ type: "command", command: formatCommand(command), dryRun: false });
    const { blender, downstream } = PERCENT;
    result = await runCommand(
      request,
      command,
      (event) =>
        send(
          event.type === "progress"
            ? { ...event, percent: Math.round(blender + (event.percent / 100) * (downstream - blender)) }
            : event,
        ),
      signal,
    );
  });

  // Ảnh đã có, nên một công cụ phía sau hỏng thì chỉ báo lại chứ không coi là hỏng cả lượt.
  const failed: string[] = [];
  for (const tool of job.downstream) {
    signal.throwIfAborted();
    const request = { tool, prompt: job.prompt, dryRun: false } as const;
    const labels: Record<DownstreamTool, string> = {
      cmd: "Chạy lệnh kiểm tra",
      unity: "Mở Unity",
      claudeDesktop: "Mở Claude Desktop",
      mcpCli: "Chạy MCP CLI",
    };
    try {
      await inStage(tool, labels[tool], async () => {
        await runCommand(request, buildCommand(request), send, signal);
      });
    } catch (error) {
      if (!(error instanceof RunError || error instanceof SetupError)) throw error;
      failed.push(`${labels[tool]}: ${error.message}`);
    }
  }
  send({
    type: "done",
    message: failed.length ? `Render xong. Bước sau bị lỗi. ${failed.join(" ")}` : "Hoàn tất",
    result,
  });
}

export async function POST(request: Request) {
  if (!isLocal(request)) return forbidden();

  let job: PipelineRequest;
  let planners: StoredKey[];
  let executors: StoredKey[];
  try {
    job = parseRequest(await request.json());
    const keys = await readKeys();
    planners = chainFor(keys, "script_planner", job.provider);
    executors = chainFor(keys, "detail_executor");
    if (!job.dryRun) {
      // Kiểm tra hết trước khi gọi AI, để không trả tiền cho kịch bản rồi mới biết thiếu Blender.
      if (!keys.length) throw new SetupError("Chưa có API key nào. Mở Kho API key để thêm.");
      const tools = toolStatuses();
      for (const tool of ["blender", ...job.downstream] as const) {
        if (!tools[tool].ready) throw new SetupError(tools[tool].detail);
      }
    }
  } catch (error) {
    return badRequest(error);
  }

  if (job.dryRun) return eventStream(async (send) => preview(job, planners, executors, send));

  const release = acquireJob();
  if (!release) return busy();
  return eventStream((send, signal) => run(job, planners, executors, send, signal).finally(release));
}
