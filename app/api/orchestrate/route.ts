import { spawn, type ChildProcess } from "node:child_process";
import { mkdir } from "node:fs/promises";
import { createInterface } from "node:readline";
import { localTools } from "@/config/localTools";
import { buildCommand, formatCommand, SetupError, toolStatuses, type Command } from "@/lib/server/commands";
import { latestResult, readResult, RENDER_DIR } from "@/lib/server/renders";
import type {
  OrchestrateEvent,
  OrchestrateRequest,
  OrchestrateStatus,
  RenderOptions,
} from "@/types/orchestrate";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Giữ trên globalThis để không mất dấu tiến trình khi `next dev` nạp lại file này. */
const state = globalThis as typeof globalThis & { activeJob?: ChildProcess | null };

/**
 * Route này chạy chương trình trên máy, nên chỉ nhận yêu cầu từ chính máy này.
 * Kiểm tra Host chặn máy khác trong mạng và DNS rebinding, kiểm tra Origin chặn trang web lạ
 * đang mở trong cùng trình duyệt.
 */
function isLocal(request: Request): boolean {
  const host = request.headers.get("host") ?? "";
  if (!/^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(host)) return false;
  const origin = request.headers.get("origin");
  return !origin || origin === `http://${host}`;
}

const forbidden = () =>
  Response.json({ message: "Chỉ dùng được trên chính máy đang chạy server (localhost)." }, { status: 403 });

const oneOf = <T extends string>(value: unknown, allowed: readonly T[]): T => {
  if (allowed.includes(value as T)) return value as T;
  throw new SetupError(`Giá trị không hợp lệ: ${String(value)}`);
};

function parseRequest(body: any): OrchestrateRequest {
  const tool = oneOf(body?.tool, ["blender", "unity", "claudeDesktop", "cmd", "mcpCli"] as const);
  const prompt = String(body.prompt ?? "").replace(/\s+/g, " ").trim().slice(0, 500);
  const dryRun = body.dryRun !== false;
  if (tool !== "blender") return { tool, prompt, dryRun };

  const o = body.options ?? {};
  const samples = Number(o.samples);
  if (!Number.isInteger(samples) || samples < 1 || samples > 4096) {
    throw new SetupError("Số mẫu phải là số nguyên từ 1 tới 4096.");
  }
  const options: RenderOptions = {
    preset: oneOf(o.preset, ["fast", "balanced", "photoreal"] as const),
    resolution: oneOf(o.resolution, ["1080p", "2k", "4k"] as const),
    samples,
    denoise: o.denoise !== false,
    draco: o.draco !== false,
    inputFile: String(o.inputFile ?? ""),
    showWindow: o.showWindow === true,
  };
  return { tool, prompt, dryRun, options };
}

export async function GET(request: Request) {
  if (!isLocal(request)) return forbidden();
  const status: OrchestrateStatus = { tools: toolStatuses(), latest: await latestResult() };
  return Response.json(status);
}

export async function POST(request: Request) {
  if (!isLocal(request)) return forbidden();

  let job: OrchestrateRequest;
  let command: Command;
  try {
    job = parseRequest(await request.json());
    command = buildCommand(job);
  } catch (error) {
    const message = error instanceof SetupError ? error.message : "Yêu cầu không đọc được.";
    return Response.json({ message }, { status: 400 });
  }
  if (!job.dryRun && !command.detached && state.activeJob) {
    return Response.json({ message: "Đang có một lượt chạy khác. Đợi xong hoặc bấm Dừng." }, { status: 409 });
  }

  const encoder = new TextEncoder();
  let stop = () => {};

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let open = true;
      const send = (event: OrchestrateEvent) => {
        if (open) controller.enqueue(encoder.encode(JSON.stringify(event) + "\n"));
      };
      const close = () => {
        if (open) controller.close();
        open = false;
      };

      send({ type: "command", command: formatCommand(command), dryRun: job.dryRun });
      if (job.dryRun) {
        send({ type: "done", message: "Chạy thử: mới xem lệnh, chưa mở chương trình nào." });
        return close();
      }

      await mkdir(RENDER_DIR, { recursive: true });
      const child = spawn(command.file, command.args, {
        cwd: process.cwd(),
        shell: false,
        windowsHide: !job.options?.showWindow,
        detached: command.detached,
        stdio: command.detached ? "ignore" : ["ignore", "pipe", "pipe"],
      });

      if (command.detached) {
        child.once("spawn", () => {
          child.unref();
          send({ type: "done", message: "Đã mở chương trình." });
          close();
        });
        child.once("error", (error) => {
          send({ type: "error", message: `Không mở được chương trình: ${error.message}` });
          close();
        });
        return;
      }

      state.activeJob = child;
      const release = () => {
        if (state.activeJob === child) state.activeJob = null;
      };
      let finished = false;
      let failure = "";
      const lastLines: string[] = [];

      // Có cửa sổ thì Blender là của người dùng: rời trang không được tắt nó.
      stop = () => {
        open = false;
        if (!job.options?.showWindow) child.kill();
      };
      const timer = job.options?.showWindow
        ? undefined
        : setTimeout(() => {
            failure = `Quá ${localTools.blender.timeoutMinutes} phút nên đã dừng.`;
            child.kill();
          }, localTools.blender.timeoutMinutes * 60_000);

      const finish = async () => {
        finished = true;
        clearTimeout(timer);
        release();
        try {
          const result = command.renderName ? await readResult(command.renderName) : undefined;
          send({ type: "done", message: "Hoàn tất", result });
        } catch {
          send({ type: "error", message: "Chạy xong nhưng không đọc được file kết quả." });
        }
        close();
      };

      const onLine = (line: string) => {
        if (!line.trim()) return;
        if (command.renderName && line.startsWith('{"step"')) {
          try {
            const { step, percent, status, message, device, denoiser, samples, width, height, understood } =
              JSON.parse(line);
            if (status === "error") {
              failure = message;
              // Chạy có cửa sổ thì Blender vẫn mở sau khi lỗi, nên phải báo ngay.
              if (job.options?.showWindow) {
                finished = true;
                release();
                send({ type: "error", message });
                close();
              }
            }
            else if (status === "completed") void finish();
            else {
              send({ type: "progress", step, percent, message, device, denoiser, samples, width, height, understood });
            }
            return;
          } catch {
            // Không phải JSON hoàn chỉnh: ghi như dòng thường.
          }
        }
        lastLines.push(line);
        if (lastLines.length > 3) lastLines.shift();
        send({ type: "log", line });
      };
      // cmd.exe in theo bảng mã của máy, còn Blender in UTF-8.
      for (const pipe of [child.stdout!, child.stderr!]) {
        createInterface({ input: pipe, crlfDelay: Infinity }).on("line", onLine);
      }

      child.once("error", (error) => {
        failure = `Không mở được chương trình: ${error.message}`;
      });
      child.once("close", (code) => {
        clearTimeout(timer);
        release();
        if (finished) return;
        if (!command.renderName && code === 0 && !failure) void finish();
        else {
          send({
            type: "error",
            message: failure || `Chương trình kết thúc với mã ${code}. ${lastLines.at(-1) ?? ""}`.trim(),
          });
          close();
        }
      });
    },
    cancel() {
      stop();
    },
  });

  return new Response(stream, {
    headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store" },
  });
}
