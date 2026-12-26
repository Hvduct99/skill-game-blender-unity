import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import type { KeyProfile, KeyRole, ProviderId } from "@/lib/providers";
import { SetupError } from "./guard";

/** Key kèm giá trị thật. Chỉ dùng trong máy chủ, không trả về cho trình duyệt. */
export interface StoredKey extends Omit<KeyProfile, "masked"> {
  apiKey: string;
}

/**
 * Key nằm NGOÀI thư mục dự án nên không thể lọt lên git, và được Windows mã hoá (DPAPI):
 * chỉ tài khoản Windows này trên máy này giải mã được, chép file đi nơi khác là vô dụng.
 */
const STORE_PATH =
  process.env.KEY_STORE_PATH ||
  path.join(process.env.LOCALAPPDATA ?? process.cwd(), "nong-trai-agent", "keys.dpapi");

const state = globalThis as typeof globalThis & {
  keyCache?: StoredKey[] | null;
  keyWrites?: Promise<unknown>;
};

/** Dữ liệu đi qua stdin, không nằm trong tham số lệnh nên tiến trình khác không đọc được. */
function dpapi(action: "Protect" | "Unprotect", input: Buffer): Promise<Buffer> {
  const script = [
    "$ErrorActionPreference = 'Stop'",
    "Add-Type -AssemblyName System.Security",
    "$data = [Convert]::FromBase64String([Console]::In.ReadToEnd().Trim())",
    `$out = [Security.Cryptography.ProtectedData]::${action}($data, $null, 'CurrentUser')`,
    "[Console]::Out.Write([Convert]::ToBase64String($out))",
  ].join("; ");
  const exe = path.join(
    process.env.SystemRoot ?? "C:\\Windows",
    "System32\\WindowsPowerShell\\v1.0\\powershell.exe",
  );
  return new Promise((resolve, reject) => {
    const child = spawn(exe, ["-NoProfile", "-NonInteractive", "-Command", script], {
      shell: false,
      windowsHide: true,
      stdio: ["pipe", "pipe", "ignore"],
    });
    let output = "";
    child.stdout.on("data", (chunk) => (output += chunk));
    child.once("error", reject);
    child.once("close", (code) =>
      code === 0 && output ? resolve(Buffer.from(output, "base64")) : reject(new Error(`DPAPI ${action} lỗi`)),
    );
    child.stdin.end(input.toString("base64"));
  });
}

export async function readKeys(): Promise<StoredKey[]> {
  if (state.keyCache) return state.keyCache;
  let file: Buffer;
  try {
    file = await readFile(STORE_PATH);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw error;
  }
  try {
    state.keyCache = JSON.parse((await dpapi("Unprotect", file)).toString("utf8")) as StoredKey[];
    return state.keyCache;
  } catch {
    throw new SetupError(`Không giải mã được kho key. Xoá file ${STORE_PATH} rồi nhập lại key.`);
  }
}

/** Các lần ghi xếp hàng, để hai thao tác cùng lúc không đè mất key của nhau. */
function change<T>(edit: (keys: StoredKey[]) => { keys: StoredKey[]; result: T }): Promise<T> {
  const write = (state.keyWrites ?? Promise.resolve()).then(async () => {
    const { keys, result } = edit([...(await readKeys())]);
    const sealed = await dpapi("Protect", Buffer.from(JSON.stringify(keys), "utf8"));
    await mkdir(path.dirname(STORE_PATH), { recursive: true });
    // Ghi ra file tạm rồi đổi tên: mất điện giữa chừng thì kho cũ vẫn nguyên.
    await writeFile(`${STORE_PATH}.tmp`, sealed);
    await rename(`${STORE_PATH}.tmp`, STORE_PATH);
    state.keyCache = keys;
    return result;
  });
  state.keyWrites = write.catch(() => {});
  return write;
}

export function mask(apiKey: string): string {
  return `${apiKey.startsWith("sk-") ? "sk-" : apiKey.slice(0, 2)}...${apiKey.slice(-4)}`;
}

export const toProfile = ({ apiKey, ...rest }: StoredKey): KeyProfile => ({ ...rest, masked: mask(apiKey) });

export function cleanKey(value: unknown): string {
  const apiKey = String(value ?? "").trim();
  if (!/^[\x21-\x7e]{16,500}$/.test(apiKey)) {
    throw new SetupError("Key không đúng dạng. Copy lại nguyên cả key, không có khoảng trắng.");
  }
  return apiKey;
}

export function cleanModel(value: unknown): string {
  const model = String(value ?? "").trim();
  if (!/^[\w./:-]{2,100}$/.test(model)) throw new SetupError("Tên model không hợp lệ.");
  return model;
}

export const addKey = (input: { provider: ProviderId; model: string; role: KeyRole; apiKey: string }) =>
  change((keys) => {
    if (keys.some((k) => k.provider === input.provider && k.apiKey === input.apiKey && k.model === input.model)) {
      throw new SetupError("Key này với model này đã có rồi.");
    }
    const added: StoredKey = { id: randomUUID(), ...input };
    return { keys: [...keys, added], result: added };
  });

export const updateKey = (id: string, patch: Partial<Pick<StoredKey, "model" | "role">>) =>
  change((keys) => {
    const found = keys.find((k) => k.id === id);
    if (!found) throw new SetupError("Key này không còn trong kho.");
    const updated = { ...found, ...patch };
    return { keys: keys.map((k) => (k.id === id ? updated : k)), result: updated };
  });

export const removeKey = (id: string) =>
  change((keys) => ({ keys: keys.filter((k) => k.id !== id), result: undefined }));
