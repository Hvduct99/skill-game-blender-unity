import type { Accent, BuildingType, Farm, FarmLink, FarmStatus } from "@/types/farm";

export const BLENDER_HUB_ID = "blender";
export const SCRIPT_FARM_ID = "script";
export const WORKSHOP_ID = "claude";

/** Ô [0, 0] là tâm đảo, dành cho Blender Photoreal Hub. */
export const INITIAL_FARMS: Farm[] = [
  {
    id: BLENDER_HUB_ID,
    name: "Blender Photoreal Hub",
    role: "Dựng cảnh, tối ưu và render ảnh chân thực bằng Cycles",
    input: "Thông số dựng cảnh, prompt, hoặc file .blend/.glb",
    output: "Ảnh PNG 16-bit và file .glb",
    building: "studio",
    accent: "red",
    status: "idle",
    slot: [0, 0],
    tool: "blender",
  },
  {
    id: SCRIPT_FARM_ID,
    name: "Script Farm",
    role: "Đọc yêu cầu và ảnh tham chiếu, viết kịch bản dựng cảnh bằng AI giá rẻ",
    input: "Prompt và ảnh tham chiếu",
    output: "Kịch bản: hình khối, máy ảnh, ánh sáng, vật liệu",
    building: "barn",
    accent: "coral",
    status: "idle",
    slot: [-1, 1],
  },
  {
    id: WORKSHOP_ID,
    name: "Claude Workshop",
    role: "Biến kịch bản thành thông số chính xác cho Blender",
    input: "Kịch bản và ảnh tham chiếu",
    output: "Thông số dựng cảnh",
    building: "cottage",
    accent: "orange",
    status: "idle",
    slot: [-1, 0],
    tool: "claudeDesktop",
  },
  {
    id: "cmd",
    name: "CMD / Optimizer",
    role: "Kiểm tra các file .glb đã xuất trước khi giao đi",
    input: "File .glb",
    output: "File .glb đã kiểm tra",
    building: "terminal",
    accent: "ember",
    status: "idle",
    slot: [0, -1],
    tool: "cmd",
  },
  {
    id: "unity",
    name: "Unity Factory",
    role: "Đưa mô hình vào game và đóng gói",
    input: "File .glb đã kiểm tra",
    output: "Bản build game",
    building: "assembly",
    accent: "coral",
    status: "idle",
    slot: [1, 0],
    tool: "unity",
  },
];

export const INITIAL_LINKS: FarmLink[] = [
  { id: "script-claude", from: SCRIPT_FARM_ID, to: WORKSHOP_ID },
  { id: "claude-blender", from: "claude", to: "blender" },
  { id: "blender-cmd", from: "blender", to: "cmd" },
  { id: "cmd-unity", from: "cmd", to: "unity" },
];

/** `base` tô mái và chi tiết chính, `deep` tô phần cần đậm hơn. */
export const ACCENTS: Record<Accent, { label: string; base: string; deep: string }> = {
  red: { label: "Đỏ", base: "#DC2626", deep: "#991B1B" },
  coral: { label: "Đỏ tươi", base: "#EF4444", deep: "#B91C1C" },
  orange: { label: "Cam", base: "#F97316", deep: "#C2410C" },
  ember: { label: "Cam đậm", base: "#EA580C", deep: "#9A3412" },
};

export const BUILDINGS: Record<BuildingType, string> = {
  studio: "Studio render",
  assembly: "Xưởng lắp ráp",
  cottage: "Nhà nhỏ",
  terminal: "Trạm máy tính",
  silo: "Silo",
  barn: "Nhà kho",
  factory: "Nhà máy",
  greenhouse: "Nhà kính",
  hub: "Trạm trung tâm",
};

export const STATUSES: Record<FarmStatus, string> = {
  idle: "Idle",
  running: "Running",
  completed: "Completed",
};
