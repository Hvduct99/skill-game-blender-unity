import { existsSync } from "node:fs";
import path from "node:path";
import { findBlender, localTools } from "@/config/localTools";
import type { OrchestrateRequest, RenderOptions, ToolId, ToolStatus } from "@/types/orchestrate";
import { SetupError } from "./guard";
import { RENDER_DIR } from "./renders";

export interface Command {
  file: string;
  args: string[];
  /** Ứng dụng có cửa sổ: mở xong là xong, không đợi nó đóng. */
  detached?: boolean;
  /** Tên bộ file kết quả, chỉ có với Blender. */
  renderName?: string;
}

const INPUT_TYPES = [".blend", ".glb", ".gltf", ".fbx", ".obj"];

const BLENDER_MISSING =
  "Chưa tìm thấy blender.exe. Cài Blender từ blender.org, hoặc dán đường dẫn vào config/localTools.ts.";

export function toolStatuses(): Record<ToolId, ToolStatus> {
  const blender = findBlender();
  const { unity, claudeDesktop, mcpCli } = localTools;
  return {
    blender: blender ? { ready: true, detail: blender } : { ready: false, detail: BLENDER_MISSING },
    unity: !existsSync(unity.path)
      ? { ready: false, detail: "Chưa tìm thấy Unity.exe. Sửa unity.path trong config/localTools.ts." }
      : !unity.projectPath
        ? { ready: false, detail: "Điền thư mục dự án vào unity.projectPath trong config/localTools.ts." }
        : { ready: true, detail: unity.projectPath },
    claudeDesktop: claudeDesktop.appId
      ? { ready: true, detail: "Mở ứng dụng Claude trên máy" }
      : { ready: false, detail: "Điền claudeDesktop.appId trong config/localTools.ts." },
    cmd: { ready: true, detail: `cmd.exe ${localTools.cmd.args.join(" ")}` },
    mcpCli: mcpCli.path
      ? { ready: existsSync(mcpCli.path), detail: mcpCli.path }
      : { ready: false, detail: "Điền mcpCli.path trong config/localTools.ts." },
  };
}

/** Kịch bản do AI viết, đã lưu ra file cho script Blender đọc. */
export interface ScriptFiles {
  renderName: string;
  scriptJson: string;
  refsJson: string;
}

export const newRenderName = () => `render-${Date.now()}`;

export const scriptFilesFor = (renderName: string): ScriptFiles => ({
  renderName,
  scriptJson: path.join(RENDER_DIR, `${renderName}-script.json`),
  refsJson: path.join(RENDER_DIR, `${renderName}-refs.json`),
});

function inputFileOf(options: RenderOptions, prompt: string): string {
  const inputFile = options.inputFile.trim().replace(/^"|"$/g, "");
  if (inputFile) {
    if (!INPUT_TYPES.includes(path.extname(inputFile).toLowerCase())) {
      throw new SetupError(`File gốc phải là một trong: ${INPUT_TYPES.join(", ")}.`);
    }
    if (!path.isAbsolute(inputFile) || !existsSync(inputFile)) {
      throw new SetupError(`Không tìm thấy file gốc: ${inputFile}. Dán đường dẫn đầy đủ, bắt đầu bằng ổ đĩa.`);
    }
  } else if (!prompt) {
    throw new SetupError("Gõ mô tả vật thể, hoặc chọn file gốc trong phần Tuỳ chọn.");
  }
  return inputFile;
}

function blenderCommand(prompt: string, options: RenderOptions, dryRun: boolean, script?: ScriptFiles): Command {
  const blender = findBlender();
  if (!blender && !dryRun) throw new SetupError(BLENDER_MISSING);

  const inputFile = script ? "" : inputFileOf(options, prompt);
  const renderName = script?.renderName ?? newRenderName();
  return {
    file: blender ?? "blender.exe",
    renderName,
    args: [
      ...(options.showWindow ? [] : ["--background"]),
      "--factory-startup",
      // File .blend lạ có thể chứa script tự chạy.
      "--disable-autoexec",
      "--python-exit-code",
      "1",
      "--python",
      path.join(process.cwd(), "scripts", "blender_optimize_render.py"),
      "--",
      // Dạng --tên=giá trị, để prompt bắt đầu bằng dấu gạch ngang không bị hiểu thành tham số.
      `--prompt=${prompt}`,
      `--output=${path.join(RENDER_DIR, `${renderName}.png`)}`,
      ...(inputFile ? [`--input=${inputFile}`] : []),
      ...(script ? [`--script-json=${script.scriptJson}`, `--refs-json=${script.refsJson}`] : []),
      `--preset=${options.preset}`,
      `--res=${options.resolution}`,
      `--samples=${options.samples}`,
      options.denoise ? "--denoise" : "--no-denoise",
      options.draco ? "--draco" : "--no-draco",
    ],
  };
}

export function buildCommand(request: OrchestrateRequest, script?: ScriptFiles): Command {
  const { tool, prompt, dryRun } = request;
  if (tool === "blender") return blenderCommand(prompt, request.options!, dryRun, script);

  const status = toolStatuses()[tool];
  if (!status.ready && !dryRun) throw new SetupError(status.detail);

  switch (tool) {
    case "unity":
      return {
        file: localTools.unity.path,
        args: ["-projectPath", localTools.unity.projectPath || "<unity.projectPath>"],
        detached: true,
      };
    case "claudeDesktop":
      return {
        file: "explorer.exe",
        args: [`shell:AppsFolder\\${localTools.claudeDesktop.appId}`],
        detached: true,
      };
    case "cmd":
      return { file: "cmd.exe", args: localTools.cmd.args };
    case "mcpCli":
      return {
        file: localTools.mcpCli.path || "<mcpCli.path>",
        args: localTools.mcpCli.args.map((a) => (a === "{prompt}" ? prompt : a)),
      };
  }
}

/** Viết lệnh theo cách dán được vào cmd.exe hoặc PowerShell (thêm & ở đầu). */
export function formatCommand({ file, args }: Command): string {
  const quote = (s: string) => (/^[\w./:\\=-]+$/.test(s) ? s : `"${s.replace(/"/g, '\\"')}"`);
  return [file, ...args].map(quote).join(" ");
}
