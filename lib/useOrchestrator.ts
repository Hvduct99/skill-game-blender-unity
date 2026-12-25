"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type {
  OrchestrateEvent,
  OrchestrateRequest,
  OrchestrateStatus,
  RenderResult,
  ToolId,
  Understood,
} from "@/types/orchestrate";

export interface Job {
  tool: ToolId;
  phase: "running" | "done" | "error";
  dryRun: boolean;
  command: string;
  percent: number;
  message: string;
  startedAt: number;
  finishedAt: number | null;
  device?: string;
  denoiser?: string;
  samples?: number;
  width?: number;
  height?: number;
  understood?: Understood;
  lines: string[];
  result?: RenderResult;
}

const MAX_LINES = 400;

function applyEvent(job: Job, event: OrchestrateEvent): Job {
  switch (event.type) {
    case "command":
      return { ...job, command: event.command };
    case "progress": {
      const { type, step, ...rest } = event;
      const known = Object.fromEntries(Object.entries(rest).filter(([, v]) => v !== undefined));
      return { ...job, ...known, lines: [...job.lines, event.message].slice(-MAX_LINES) };
    }
    case "log":
      return { ...job, lines: [...job.lines, event.line].slice(-MAX_LINES) };
    case "done":
      return {
        ...job,
        phase: "done",
        percent: 100,
        message: event.message,
        result: event.result,
        finishedAt: Date.now(),
      };
    case "error":
      return { ...job, phase: "error", message: event.message, finishedAt: Date.now() };
  }
}

/** Gửi việc cho /api/orchestrate và đọc tiến độ trả về theo từng dòng. */
export function useOrchestrator() {
  const [status, setStatus] = useState<OrchestrateStatus | null>(null);
  const [latest, setLatest] = useState<RenderResult | null>(null);
  const [job, setJob] = useState<Job | null>(null);
  const abort = useRef<AbortController | null>(null);

  useEffect(() => {
    fetch("/api/orchestrate")
      .then((r) => (r.ok ? (r.json() as Promise<OrchestrateStatus>) : Promise.reject()))
      .then((s) => {
        setStatus(s);
        setLatest((current) => current ?? s.latest);
      })
      .catch(() => setStatus(null));
  }, []);

  const run = useCallback(async (request: OrchestrateRequest): Promise<Job["phase"]> => {
    const controller = new AbortController();
    abort.current = controller;
    let current: Job = {
      tool: request.tool,
      phase: "running",
      dryRun: request.dryRun,
      command: "",
      percent: 0,
      message: "Đang gửi yêu cầu",
      startedAt: Date.now(),
      finishedAt: null,
      lines: [],
    };
    const update = (event: OrchestrateEvent) => {
      current = applyEvent(current, event);
      setJob(current);
      if (event.type === "done" && event.result) setLatest(event.result);
    };
    setJob(current);

    try {
      const response = await fetch("/api/orchestrate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(request),
        signal: controller.signal,
      });
      if (!response.ok || !response.body) {
        const body = await response.json().catch(() => null);
        throw new Error(body?.message ?? `Máy chủ trả lỗi ${response.status}.`);
      }
      const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
      let buffer = "";
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += value;
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";
        lines.filter(Boolean).forEach((line) => update(JSON.parse(line)));
      }
      if (current.phase === "running") throw new Error("Mất kết nối với máy chủ giữa chừng.");
    } catch (error) {
      const message = controller.signal.aborted
        ? "Đã dừng theo yêu cầu."
        : error instanceof Error
          ? error.message
          : "Lỗi không rõ.";
      update({ type: "error", message });
    }
    return current.phase;
  }, []);

  const stop = useCallback(() => abort.current?.abort(), []);

  return { status, latest, job, run, stop };
}
