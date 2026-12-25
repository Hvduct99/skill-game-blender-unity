import { mkdir, readFile, readdir } from "node:fs/promises";
import path from "node:path";
import type { RenderResult } from "@/types/orchestrate";

export const RENDER_DIR = path.join(process.cwd(), "public", "renders");

export async function readResult(name: string): Promise<RenderResult> {
  const text = await readFile(path.join(RENDER_DIR, `${name}.json`), "utf8");
  return { ...JSON.parse(text), name };
}

/** Tên file chứa thời gian nên xếp theo tên là xếp theo thời gian. */
export async function latestResult(): Promise<RenderResult | null> {
  await mkdir(RENDER_DIR, { recursive: true });
  const names = (await readdir(RENDER_DIR))
    .filter((f) => /^render-\d+\.json$/.test(f))
    .sort()
    .reverse();
  for (const file of names) {
    try {
      return await readResult(file.slice(0, -5));
    } catch {
      // File ghi dở hoặc hỏng: thử bộ cũ hơn.
    }
  }
  return null;
}
