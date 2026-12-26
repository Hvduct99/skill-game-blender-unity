"use client";

import { useCallback, useEffect, useState } from "react";
import type { KeyProfile, KeyRole, KeyTest, ProviderId } from "@/lib/providers";

async function call<T>(method: string, body?: unknown, query = ""): Promise<T> {
  const response = await fetch(`/api/keys${query}`, {
    method,
    ...(body !== undefined && { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
  });
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new Error(data?.message ?? `Máy chủ trả lỗi ${response.status}.`);
  return data as T;
}

/** Danh sách key đã che. Trình duyệt chỉ gửi key thật đi một lần, lúc thêm mới. */
export function useKeys() {
  const [keys, setKeys] = useState<KeyProfile[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    call<{ keys: KeyProfile[] }>("GET")
      .then((data) => setKeys(data.keys))
      .catch((e: Error) => {
        setKeys([]);
        setError(e.message);
      });
  }, []);

  const add = useCallback(
    async (input: { provider: ProviderId; model: string; role: KeyRole; apiKey: string }) => {
      const { key } = await call<{ key: KeyProfile }>("POST", input);
      setKeys((all) => [...(all ?? []), key]);
      setError(null);
      return key;
    },
    [],
  );

  const update = useCallback(async (id: string, patch: { role?: KeyRole; model?: string }) => {
    const { key } = await call<{ key: KeyProfile }>("PATCH", { id, ...patch });
    setKeys((all) => (all ?? []).map((k) => (k.id === id ? key : k)));
  }, []);

  const remove = useCallback(async (id: string) => {
    await call("DELETE", undefined, `?id=${encodeURIComponent(id)}`);
    setKeys((all) => (all ?? []).filter((k) => k.id !== id));
  }, []);

  const test = useCallback((id: string) => call<KeyTest>("POST", { action: "test", id }), []);

  return { keys, error, add, update, remove, test };
}

export type Keys = ReturnType<typeof useKeys>;
