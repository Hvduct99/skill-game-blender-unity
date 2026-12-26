/** Danh mục nhà cung cấp AI. File này không chứa key nên giao diện dùng chung được. */

export type ProviderId = "gemini" | "openai" | "claude" | "deepseek" | "grok";

/** Việc mà một key được giao trong dây chuyền. */
export type KeyRole = "script_planner" | "detail_executor" | "fallback";

export interface Provider {
  label: string;
  defaultRole: KeyRole;
  defaultModel: string;
  /** Gợi ý ban đầu. Bấm Kiểm tra thì lấy danh sách thật từ nhà cung cấp. */
  models: string[];
  keyUrl: string;
  note: string;
}

// Tên model và giá tra ngày 26/12/2026 trên trang tài liệu của từng hãng.
export const PROVIDERS: Record<ProviderId, Provider> = {
  gemini: {
    label: "Google Gemini",
    defaultRole: "script_planner",
    defaultModel: "gemini-3.8-flash",
    models: ["gemini-3.8-flash", "gemini-3.5-flash-lite", "gemini-helium", "gemini-4-neon"],
    keyUrl: "https://aistudio.google.com/apikey",
    note: "Có gói miễn phí, xem được ảnh. Hợp để viết kịch bản.",
  },
  deepseek: {
    label: "DeepSeek",
    defaultRole: "script_planner",
    defaultModel: "deepseek-flash",
    models: ["deepseek-flash", "deepseek-v4-pro"],
    keyUrl: "https://platform.deepseek.com/api_keys",
    note: "Rất rẻ. deepseek-flash xem được ảnh, deepseek-v4-pro thì không.",
  },
  claude: {
    label: "Anthropic Claude",
    defaultRole: "detail_executor",
    defaultModel: "claude-opus-5-6",
    models: ["claude-opus-5-6", "claude-sonnet-5-6", "claude-haiku-5-5"],
    keyUrl: "https://platform.claude.com/settings/keys",
    note: "Tính thông số chính xác cho Blender. Trả tiền theo lượng dùng.",
  },
  openai: {
    label: "OpenAI",
    defaultRole: "fallback",
    defaultModel: "gpt-6-luna",
    models: ["gpt-6-luna", "gpt-6.1-terra", "gpt-6.2-sol"],
    keyUrl: "https://platform.openai.com/api-keys",
    note: "Bản Luna rẻ, xem được ảnh. Hợp làm dự phòng.",
  },
  grok: {
    label: "xAI Grok",
    defaultRole: "fallback",
    defaultModel: "grok-4.7",
    models: ["grok-4.7", "grok-4.3"],
    keyUrl: "https://console.x.ai",
    note: "Dùng làm dự phòng.",
  },
};

export const PROVIDER_IDS = Object.keys(PROVIDERS) as ProviderId[];

export const ROLES: Record<KeyRole, string> = {
  script_planner: "Viết kịch bản",
  detail_executor: "Làm chi tiết",
  fallback: "Dự phòng",
};

export const ROLE_IDS = Object.keys(ROLES) as KeyRole[];

/** Thông tin một key mà trình duyệt được thấy. Key thật không bao giờ rời máy chủ. */
export interface KeyProfile {
  id: string;
  provider: ProviderId;
  model: string;
  role: KeyRole;
  /** Dạng che, ví dụ "sk-...a1b2". */
  masked: string;
}

export interface KeyTest {
  ok: boolean;
  message: string;
  /** Các model mà key này dùng được. */
  models: string[];
}

/**
 * Thứ tự thử key cho một giai đoạn: key đúng vai trò, rồi key dự phòng, cuối cùng là các key còn lại.
 * Nhờ vậy chỉ có một key thì cả hai giai đoạn vẫn chạy được.
 */
export function chainFor<T extends { role: KeyRole; provider: ProviderId }>(
  profiles: T[],
  role: Exclude<KeyRole, "fallback">,
  prefer?: ProviderId,
): T[] {
  const rank = (p: T) => (p.provider === prefer ? 0 : p.role === role ? 1 : p.role === "fallback" ? 2 : 3);
  return [...profiles].sort((a, b) => rank(a) - rank(b));
}
