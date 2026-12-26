import { buildCommand, formatCommand, toolStatuses, type Command } from "@/lib/server/commands";
import { badRequest, forbidden, isLocal, oneOf } from "@/lib/server/guard";
import { latestResult } from "@/lib/server/renders";
import { acquireJob, busy, cleanPrompt, eventStream, parseOptions, runCommand } from "@/lib/server/runner";
import type { OrchestrateRequest, OrchestrateStatus } from "@/types/orchestrate";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function parseRequest(body: any): OrchestrateRequest {
  const tool = oneOf(body?.tool, ["blender", "unity", "claudeDesktop", "cmd", "mcpCli"] as const);
  const prompt = cleanPrompt(body.prompt, 500);
  const dryRun = body.dryRun !== false;
  return tool === "blender"
    ? { tool, prompt, dryRun, options: parseOptions(body.options) }
    : { tool, prompt, dryRun };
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
    return badRequest(error);
  }

  const start = { type: "command", command: formatCommand(command), dryRun: job.dryRun } as const;
  if (job.dryRun) {
    return eventStream(async (send) => {
      send(start);
      send({ type: "done", message: "Chạy thử: mới xem lệnh, chưa mở chương trình nào." });
    });
  }

  // Mở ứng dụng có cửa sổ thì không chiếm chỗ của Blender.
  const release = command.detached ? () => {} : acquireJob();
  if (!release) return busy();
  return eventStream(async (send, signal) => {
    try {
      send(start);
      const result = await runCommand(job, command, send, signal);
      send({ type: "done", message: command.detached ? "Đã mở chương trình." : "Hoàn tất", result });
    } finally {
      release();
    }
  });
}
