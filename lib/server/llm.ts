import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import { PROVIDERS, type KeyTest, type ProviderId } from "@/lib/providers";
import { mask, type StoredKey } from "./keyStore";

export type ContentPart =
  | { type: "text"; text: string }
  | { type: "image"; mediaType: "image/png" | "image/jpeg" | "image/webp"; data: string };

export interface JsonRequest<T> {
  system: string;
  content: ContentPart[];
  schema: z.ZodType<T>;
  schemaName: string;
}

/** Lỗi khi gọi AI. `retry` = thử lại cùng key có thể được (nghẽn, trả JSON hỏng). */
export class ProviderError extends Error {
  constructor(
    message: string,
    readonly retry = false,
    readonly status?: number,
  ) {
    super(message);
  }
}

const CALL_TIMEOUT = 4 * 60_000;
const TEST_TIMEOUT = 20_000;

/** Đổi địa chỉ máy chủ bằng biến môi trường, ví dụ GEMINI_BASE_URL (dùng cho proxy và để kiểm thử). */
const baseUrl = (provider: ProviderId, fallback: string) =>
  (process.env[`${provider.toUpperCase()}_BASE_URL`] || fallback).replace(/\/$/, "");

/** Bốn hãng này đều nhận định dạng Chat Completions. Claude đi qua SDK chính thức. */
const CHAT_API: Record<
  Exclude<ProviderId, "claude">,
  { base: string; jsonSchema: boolean; extra?: Record<string, unknown> }
> = {
  gemini: { base: "https://generativelanguage.googleapis.com/v1beta/openai", jsonSchema: true },
  openai: { base: "https://api.openai.com/v1", jsonSchema: true },
  grok: { base: "https://api.x.ai/v1", jsonSchema: true },
  // DeepSeek chỉ có chế độ "json_object", nên khuôn JSON phải viết vào phần hướng dẫn.
  deepseek: { base: "https://api.deepseek.com", jsonSchema: false, extra: { max_tokens: 32000 } },
};

function explain(provider: ProviderId, status: number, detail: string): ProviderError {
  const { label } = PROVIDERS[provider];
  // Gemini và Grok báo key sai bằng mã 400, không phải 401.
  if (status === 401 || (status === 400 && /api key/i.test(detail))) {
    return new ProviderError(`${label} không nhận key này.`, false, status);
  }
  if (status === 402) return new ProviderError(`Tài khoản ${label} hết tiền.`, false, status);
  if (status === 403) return new ProviderError(`Key ${label} không có quyền dùng model này.`, false, status);
  if (status === 404) return new ProviderError(`${label} không có model này.`, false, status);
  if (status === 429) return new ProviderError(`${label} báo hết lượt hoặc gọi quá nhanh.`, true, status);
  if (status >= 500) return new ProviderError(`${label} đang quá tải (mã ${status}).`, true, status);
  return new ProviderError(`${label} từ chối yêu cầu (mã ${status}): ${detail.slice(0, 240)}`, false, status);
}

/** Một số hãng chép lại key trong thông báo lỗi. Che đi trước khi lỗi ra tới giao diện. */
function redact(error: unknown, provider: ProviderId, apiKey: string): ProviderError {
  const known =
    error instanceof ProviderError
      ? error
      : new ProviderError(`Không kết nối được tới ${PROVIDERS[provider].label}.`, true);
  return new ProviderError(known.message.split(apiKey).join(mask(apiKey)), known.retry, known.status);
}

async function readError(response: Response): Promise<string> {
  const text = await response.text().catch(() => "");
  try {
    const body = JSON.parse(text);
    const first = Array.isArray(body) ? body[0] : body;
    return String(first?.error?.message ?? first?.error ?? first?.message ?? text);
  } catch {
    return text;
  }
}

function strictSchema(schema: z.ZodType): Record<string, unknown> {
  const { $schema: _, ...json } = z.toJSONSchema(schema) as Record<string, unknown>;
  return json;
}

// ------------------------------------------------------------------ Claude

const claudeClient = (apiKey: string) =>
  new Anthropic({
    apiKey,
    baseURL: process.env.CLAUDE_BASE_URL || undefined,
    maxRetries: 1,
  });

function claudeError(error: unknown): unknown {
  // Lỗi mất mạng cũng thuộc APIError nhưng không có mã trạng thái.
  if (error instanceof Anthropic.APIError && typeof error.status === "number") {
    return explain("claude", error.status, error.message);
  }
  return error;
}

async function askClaude(key: StoredKey, request: JsonRequest<unknown>, signal: AbortSignal): Promise<string> {
  const content = request.content.map((part): Anthropic.Beta.BetaContentBlockParam =>
    part.type === "text"
      ? part
      : { type: "image", source: { type: "base64", media_type: part.mediaType, data: part.data } },
  );
  let message: Anthropic.Beta.BetaMessage;
  try {
    message = await claudeClient(key.apiKey)
      .beta.messages.stream(
        {
          model: key.model,
          max_tokens: 64000,
          system: request.system,
          messages: [{ role: "user", content }],
          output_config: { format: { type: "json_schema", schema: strictSchema(request.schema) } },
          // Bộ lọc an toàn từ chối nhầm thì máy chủ của Claude tự chuyển sang model dự phòng.
          betas: ["server-side-fallback-2026-07-01"],
          fallbacks: "default",
        },
        { signal },
      )
      .finalMessage();
  } catch (error) {
    throw claudeError(error);
  }
  if (message.stop_reason === "refusal") throw new ProviderError("Claude từ chối nội dung này.");
  if (message.stop_reason !== "end_turn") {
    throw new ProviderError(`Claude chưa trả đủ kết quả (${message.stop_reason}).`, true);
  }
  const text = message.content.findLast((block) => block.type === "text");
  return text?.type === "text" ? text.text : "";
}

// ------------------------------------------------------------------ các hãng dùng Chat Completions

async function askChat(
  key: StoredKey & { provider: Exclude<ProviderId, "claude"> },
  request: JsonRequest<unknown>,
  signal: AbortSignal,
): Promise<string> {
  const api = CHAT_API[key.provider];
  const { label } = PROVIDERS[key.provider];
  const schema = strictSchema(request.schema);

  const send = (withSchema: boolean) =>
    fetch(`${baseUrl(key.provider, api.base)}/chat/completions`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${key.apiKey}` },
      signal,
      body: JSON.stringify({
        model: key.model,
        ...api.extra,
        response_format: withSchema
          ? { type: "json_schema", json_schema: { name: request.schemaName, strict: true, schema } }
          : { type: "json_object" },
        messages: [
          {
            role: "system",
            content: withSchema
              ? request.system
              : `${request.system}\n\nReply with one JSON object only. Every key is required. It must match this JSON Schema:\n${JSON.stringify(schema)}`,
          },
          {
            role: "user",
            content: request.content.map((part) =>
              part.type === "text"
                ? part
                : { type: "image_url", image_url: { url: `data:${part.mediaType};base64,${part.data}` } },
            ),
          },
        ],
      }),
    });

  let response = await send(api.jsonSchema);
  if (!response.ok) {
    const detail = await readError(response);
    // Model đời cũ có thể chưa nhận khuôn JSON: thử lại một lần ở chế độ JSON thường.
    if (!(api.jsonSchema && response.status === 400 && /schema|response_format/i.test(detail))) {
      throw explain(key.provider, response.status, detail);
    }
    response = await send(false);
    if (!response.ok) throw explain(key.provider, response.status, await readError(response));
  }
  const body = await response.json();
  const choice = body?.choices?.[0];
  if (choice?.message?.refusal) throw new ProviderError(`${label} từ chối nội dung này.`);
  if (choice?.finish_reason === "length") throw new ProviderError(`${label} trả lời bị cắt giữa chừng.`, true);
  return String(choice?.message?.content ?? "");
}

// ------------------------------------------------------------------ dùng chung

function parseJson<T>(text: string, schema: z.ZodType<T>, label: string): T {
  let value: unknown;
  try {
    value = JSON.parse(text.trim().replace(/^```(?:json)?\s*|\s*```$/g, ""));
  } catch {
    throw new ProviderError(`${label} trả về nội dung không phải JSON.`, true);
  }
  const parsed = schema.safeParse(value);
  if (parsed.success) return parsed.data;
  const issue = parsed.error.issues[0];
  throw new ProviderError(`${label} trả JSON sai khuôn ở "${issue.path.join(".")}".`, true);
}

async function askOnce<T>(key: StoredKey, request: JsonRequest<T>, signal: AbortSignal): Promise<T> {
  const { provider } = key;
  const limited = AbortSignal.any([signal, AbortSignal.timeout(CALL_TIMEOUT)]);
  try {
    const text =
      provider === "claude"
        ? await askClaude(key, request, limited)
        : await askChat({ ...key, provider }, request, limited);
    return parseJson(text, request.schema, PROVIDERS[provider].label);
  } catch (error) {
    signal.throwIfAborted();
    if (limited.aborted) throw new ProviderError(`${PROVIDERS[provider].label} trả lời quá lâu.`);
    throw redact(error, provider, key.apiKey);
  }
}

/**
 * Hỏi lần lượt từng key trong `chain` cho tới khi có câu trả lời đúng khuôn.
 * Lỗi tạm thời được thử lại một lần trên cùng key trước khi chuyển sang key sau.
 */
export async function askWithFallback<T>(
  chain: StoredKey[],
  request: JsonRequest<T>,
  signal: AbortSignal,
  onNote: (message: string) => void,
  onUse: (key: StoredKey) => void,
): Promise<T> {
  const failures: string[] = [];
  for (const [i, key] of chain.entries()) {
    onUse(key);
    for (let attempt = 1; ; attempt++) {
      try {
        return await askOnce(key, request, signal);
      } catch (error) {
        signal.throwIfAborted();
        const { message, retry } = error as ProviderError;
        if (retry && attempt === 1) {
          onNote(`${message} Thử lại sau 2 giây.`);
          await new Promise((resolve) => setTimeout(resolve, 2000));
          signal.throwIfAborted();
          continue;
        }
        failures.push(message);
        const next = chain[i + 1];
        if (next) onNote(`${message} Chuyển sang ${PROVIDERS[next.provider].label} (${next.model}).`);
        break;
      }
    }
  }
  throw new ProviderError([...new Set(failures)].join(" "));
}

/** Kiểm tra key bằng cách xin danh sách model: không tốn tiền và biết luôn key dùng được model nào. */
export async function testKey(key: StoredKey): Promise<KeyTest> {
  const { provider, apiKey, model } = key;
  try {
    let models: string[];
    if (provider === "claude") {
      try {
        const page = await claudeClient(apiKey).models.list({ limit: 1000 }, { timeout: TEST_TIMEOUT });
        models = page.data.map((m) => m.id);
      } catch (error) {
        throw claudeError(error);
      }
    } else {
      const response = await fetch(`${baseUrl(provider, CHAT_API[provider].base)}/models`, {
        headers: { Authorization: `Bearer ${apiKey}` },
        signal: AbortSignal.timeout(TEST_TIMEOUT),
      });
      if (!response.ok) throw explain(provider, response.status, await readError(response));
      const body = await response.json();
      // Gemini trả tên dạng "models/gemini-...".
      models = (body?.data ?? []).map((m: { id: string }) => String(m.id).replace(/^models\//, ""));
    }
    models.sort();
    if (models.length && !models.includes(model)) {
      return { ok: false, message: `Key đúng, nhưng không thấy model "${model}". Chọn model khác.`, models };
    }
    return { ok: true, message: "Kết nối được. Key và model đều dùng được.", models };
  } catch (error) {
    return { ok: false, message: redact(error, provider, apiKey).message, models: [] };
  }
}
