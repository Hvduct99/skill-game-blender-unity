import { spawn } from "node:child_process";
import { mkdir } from "node:fs/promises";
import { createInterface } from "node:readline";
import { localTools } from "@/config/localTools";
import type {
  OrchestrateEvent,
  OrchestrateRequest,
  RenderOptions,
  RenderResult,
} from "@/types/orchestrate";
import type { Command } from "./commands";
import { oneOf, SetupError } from "./guard";
import { readResult, RENDER_DIR } from "./renders";

export type Send = (event: OrchestrateEvent) => void;

/** Lỗi của chương trình đang chạy, nội dung hiện thẳng lên giao diện. */
export class RunError extends Error {}

/** Giữ trên globalThis để không mất dấu khi `next dev` nạp lại file này. */
const state = globalThis as typeof globalThis & { jobRunning?: boolean };

/** Giữ chỗ chạy duy nhất. Trả về hàm nhả chỗ, hoặc null nếu đang có lượt khác. */
export function acquireJob(): (() => void) | null {
  if (state.jobRunning) return null;
  state.jobRunning = true;
  return () => {
    state.jobRunning = false;
  };
}

export const busy = () =>
  Response.json({ message: "Đang có một lượt chạy khác. Đợi xong hoặc bấm Dừng." }, { status: 409 });

export const cleanPrompt = (value: unknown, limit: number) =>
  String(value ?? "").replace(/\s+/g, " ").trim().slice(0, limit);

export function parseOptions(raw: any): RenderOptions {
  const samples = Number(raw?.samples);
  if (!Number.isInteger(samples) || samples < 1 || samples > 4096) {
    throw new SetupError("Số mẫu phải là số nguyên từ 1 tới 4096.");
  }
  return {
    preset: oneOf(raw.preset, ["fast", "balanced", "photoreal"] as const),
    resolution: oneOf(raw.resolution, ["1080p", "2k", "4k"] as const),
    samples,
    denoise: raw.denoise !== false,
    draco: raw.draco !== false,
    inputFile: String(raw.inputFile ?? ""),
    showWindow: raw.showWindow === true,
  };
}

/**
 * Trả kết quả về dần, mỗi sự kiện một dòng JSON. Trình duyệt ngắt kết nối (bấm Dừng, đóng trang)
 * thì `signal` báo huỷ.
 */
export function eventStream(work: (send: Send, signal: AbortSignal) => Promise<void>): Response {
  const encoder = new TextEncoder();
  const abort = new AbortController();
  let open = true;
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const send: Send = (event) => {
        if (open) controller.enqueue(encoder.encode(JSON.stringify(event) + "\n"));
      };
      void work(send, abort.signal)
        .catch((error) => {
          const known = error instanceof RunError || error instanceof SetupError;
          if (!known && !abort.signal.aborted) console.error(error);
          send({ type: "error", message: known ? error.message : "Máy chủ gặp lỗi, xem cửa sổ chạy npm." });
        })
        .finally(() => {
          if (open) controller.close();
          open = false;
        });
    },
    cancel() {
      open = false;
      abort.abort();
    },
  });
  return new Response(stream, {
    headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store" },
  });
}

/** Chạy một chương trình tới khi xong. Ném RunError nếu hỏng. */
export async function runCommand(
  job: OrchestrateRequest,
  command: Command,
  send: Send,
  signal: AbortSignal,
): Promise<RenderResult | undefined> {
  await mkdir(RENDER_DIR, { recursive: true });
  signal.throwIfAborted();
  const inWindow = job.options?.showWindow === true;
  const child = spawn(command.file, command.args, {
    cwd: process.cwd(),
    shell: false,
    windowsHide: !inWindow,
    detached: command.detached,
    stdio: command.detached ? "ignore" : ["ignore", "pipe", "pipe"],
  });

  if (command.detached) {
    return new Promise((resolve, reject) => {
      child.once("spawn", () => {
        child.unref();
        resolve(undefined);
      });
      child.once("error", (error) => reject(new RunError(`Không mở được chương trình: ${error.message}`)));
    });
  }

  let failure = "";
  const lastLines: string[] = [];
  // Có cửa sổ thì Blender là của người dùng: rời trang hay quá giờ đều không được tắt nó.
  const stop = () => {
    if (!inWindow) child.kill();
  };
  signal.addEventListener("abort", stop, { once: true });
  const minutes = localTools.blender.timeoutMinutes;
  const timer = setTimeout(() => {
    if (!inWindow) failure = `Quá ${minutes} phút nên đã dừng.`;
    stop();
  }, minutes * 60_000);

  try {
    await new Promise<void>((resolve, reject) => {
      const onLine = (line: string) => {
        if (!line.trim()) return;
        if (command.renderName && line.startsWith('{"stage"')) {
          try {
            const { status, message, stage, percent, device, denoiser, samples, width, height, understood } =
              JSON.parse(line);
            if (status === "error") {
              failure = message;
              // Chạy có cửa sổ thì Blender vẫn mở sau khi lỗi, nên phải báo ngay.
              if (inWindow) reject(new RunError(message));
            } else if (status === "completed") resolve();
            else {
              send({ type: "progress", step: stage, percent, message, device, denoiser, samples, width, height, understood });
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
        if (!command.renderName && code === 0 && !failure) resolve();
        else {
          reject(new RunError(failure || `Chương trình kết thúc với mã ${code}. ${lastLines.at(-1) ?? ""}`.trim()));
        }
      });
    });
  } finally {
    clearTimeout(timer);
    signal.removeEventListener("abort", stop);
  }

  if (!command.renderName) return undefined;
  try {
    return await readResult(command.renderName);
  } catch {
    throw new RunError("Chạy xong nhưng không đọc được file kết quả.");
  }
}
