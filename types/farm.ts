import type { ToolId } from "./orchestrate";

export type FarmStatus = "idle" | "running" | "completed";

export type BuildingType =
  | "studio"
  | "assembly"
  | "cottage"
  | "terminal"
  | "silo"
  | "barn"
  | "factory"
  | "greenhouse"
  | "hub";

export type Accent = "red" | "coral" | "orange" | "ember";

/** Ô trên lưới: [cột, hàng]. */
export type Slot = [number, number];

export interface Farm {
  id: string;
  /** Tên phải là duy nhất: phiếu giao việc (.md) ghép với farm theo tên. */
  name: string;
  role: string;
  input: string;
  output: string;
  building: BuildingType;
  accent: Accent;
  status: FarmStatus;
  slot: Slot;
  /** Phần mềm trên máy mà trạm này mở được, khai báo trong config/localTools.ts. */
  tool?: ToolId;
}

/** Đường ống: output của `from` chảy vào input của `to`. */
export interface FarmLink {
  id: string;
  from: string;
  to: string;
}

export interface WorkTask {
  text: string;
  done: boolean;
}

export interface WorkOrder {
  goal: string;
  criteria: string;
  tasks: WorkTask[];
}

export interface NewFarmInput {
  name: string;
  role: string;
  input: string;
  output: string;
  building: BuildingType;
  accent: Accent;
  inputFrom: string | null;
  outputTo: string | null;
}
