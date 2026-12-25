export type ToolId = "blender" | "unity" | "claudeDesktop" | "cmd" | "mcpCli";

export type QualityPreset = "fast" | "balanced" | "photoreal";
export type Resolution = "1080p" | "2k" | "4k";

export interface RenderOptions {
  preset: QualityPreset;
  resolution: Resolution;
  samples: number;
  denoise: boolean;
  draco: boolean;
  /** File .blend/.glb/.gltf/.fbx/.obj trên máy, thay cho dựng cảnh từ prompt. */
  inputFile: string;
  /** Mở cửa sổ Blender thay vì chạy ngầm. */
  showWindow: boolean;
}

export interface OrchestrateRequest {
  tool: ToolId;
  prompt: string;
  dryRun: boolean;
  options?: RenderOptions;
}

/** Từ khoá mà script Blender nhận ra trong prompt. */
export interface Understood {
  subjects: string[];
  finish: string | null;
  color: string | null;
  mood: string | null;
  recognized: boolean;
}

/** Nội dung file .json mà script ghi ra sau khi render, cộng thêm tên bộ file. */
export interface RenderResult {
  name: string;
  prompt: string;
  input: string | null;
  preset: QualityPreset;
  width: number;
  height: number;
  samples: number;
  denoiser: string;
  device: string;
  lighting: string;
  draco: boolean;
  renderSeconds: number;
  totalSeconds: number;
  glbBytes: number;
  pngBytes: number;
  blenderVersion: string;
  understood: Understood | null;
}

/** Mỗi dòng trong luồng trả về của POST /api/orchestrate là một sự kiện. */
export type OrchestrateEvent =
  | { type: "command"; command: string; dryRun: boolean }
  | {
      type: "progress";
      step: string;
      percent: number;
      message: string;
      device?: string;
      denoiser?: string;
      samples?: number;
      width?: number;
      height?: number;
      understood?: Understood;
    }
  | { type: "log"; line: string }
  | { type: "done"; message: string; result?: RenderResult }
  | { type: "error"; message: string };

export interface ToolStatus {
  ready: boolean;
  /** Đường dẫn đang dùng, hoặc việc cần làm khi chưa sẵn sàng. */
  detail: string;
}

export interface OrchestrateStatus {
  tools: Record<ToolId, ToolStatus>;
  latest: RenderResult | null;
}
