"use client";

import { ArrowDown, LogIn, LogOut, Play, ScrollText } from "lucide-react";
import { BUILDINGS, STATUSES } from "@/data/farms";
import type { Farm, FarmLink, FarmStatus, WorkOrder } from "@/types/farm";
import type { ToolId, ToolStatus } from "@/types/orchestrate";
import { Dock } from "./Dock";
import { WorkOrderEditor } from "./WorkOrderEditor";

interface Props {
  farm: Farm;
  farms: Farm[];
  links: FarmLink[];
  order: WorkOrder;
  markdown: string;
  /** Phần mềm trên máy gắn với farm này, nếu có. */
  tool: ({ id: ToolId } & ToolStatus) | null;
  dryRun: boolean;
  busy: boolean;
  onLaunch: (tool: ToolId) => void;
  onOpenLog: () => void;
  onClose: () => void;
  onSelect: (id: string) => void;
  onStatus: (status: FarmStatus) => void;
  onOrder: (order: WorkOrder) => void;
}

export function Inspector({
  farm,
  farms,
  links,
  order,
  markdown,
  tool,
  dryRun,
  busy,
  onLaunch,
  onOpenLog,
  onClose,
  onSelect,
  onStatus,
  onOrder,
}: Props) {
  const sources = farms.filter((f) => links.some((l) => l.from === f.id && l.to === farm.id));
  const targets = farms.filter((f) => links.some((l) => l.to === f.id && l.from === farm.id));

  const farmButton = (f: Farm) => (
    <button
      key={f.id}
      type="button"
      onClick={() => onSelect(f.id)}
      className="font-semibold text-red-700 underline decoration-red-300 underline-offset-2 hover:decoration-red-700"
    >
      {f.name}
    </button>
  );

  return (
    <Dock title={farm.name} onClose={onClose}>
      <p className="text-sm leading-relaxed text-stone-700">{farm.role}</p>
      <p className="mt-1 text-xs text-stone-600">Kiểu công trình: {BUILDINGS[farm.building]}</p>

      <div className="mt-4 flex flex-col items-center">
        <div className="w-full rounded-xl bg-orange-50 p-3">
          <p className="flex items-center gap-1.5 text-xs font-semibold text-orange-800">
            <LogIn className="h-3.5 w-3.5" /> Input
          </p>
          <p className="mt-1 break-words text-sm font-medium text-stone-900">{farm.input}</p>
          {sources.length > 0 && (
            <p className="mt-1 flex flex-wrap gap-x-2 text-xs text-stone-600">
              Nhận từ {sources.map(farmButton)}
            </p>
          )}
        </div>
        <ArrowDown className="my-1 h-4 w-4 text-orange-600" aria-hidden />
        <div className="w-full rounded-xl bg-red-50 p-3">
          <p className="flex items-center gap-1.5 text-xs font-semibold text-red-800">
            <LogOut className="h-3.5 w-3.5" /> Output
          </p>
          <p className="mt-1 break-words text-sm font-medium text-stone-900">{farm.output}</p>
          {targets.length > 0 && (
            <p className="mt-1 flex flex-wrap gap-x-2 text-xs text-stone-600">
              Giao cho {targets.map(farmButton)}
            </p>
          )}
        </div>
      </div>

      {tool?.id === "blender" && (
        <div className="mt-4">
          <button type="button" className="btn-primary w-full" onClick={onOpenLog}>
            <ScrollText className="h-4 w-4" /> Xem ảnh và nhật ký
          </button>
          <p className="mt-1.5 text-xs leading-relaxed text-stone-600">
            {tool.ready ? "Gõ prompt ở thanh dưới để render." : tool.detail}
          </p>
        </div>
      )}
      {tool && tool.id !== "blender" && (
        <div className="mt-4">
          <button
            type="button"
            className="btn-primary w-full"
            disabled={busy || (!tool.ready && !dryRun)}
            onClick={() => onLaunch(tool.id)}
          >
            <Play className="h-4 w-4" /> {dryRun ? "Xem lệnh" : `Chạy ${farm.name}`}
          </button>
          <p className="mt-1.5 break-words text-xs leading-relaxed text-stone-600">{tool.detail}</p>
        </div>
      )}

      <fieldset className="mt-4">
        <legend className="label">Trạng thái</legend>
        <div className="grid grid-cols-3 gap-1 rounded-xl bg-stone-900/5 p-1">
          {(Object.keys(STATUSES) as FarmStatus[]).map((status) => (
            <button
              key={status}
              type="button"
              aria-pressed={farm.status === status}
              onClick={() => onStatus(status)}
              className={`rounded-lg px-1 py-1.5 text-xs font-semibold transition-colors ${
                farm.status === status
                  ? "bg-red-600 text-white"
                  : "text-stone-700 hover:bg-white"
              }`}
            >
              {STATUSES[status]}
            </button>
          ))}
        </div>
      </fieldset>

      <section className="mt-5 border-t border-orange-900/10 pt-4">
        <h3 className="mb-3 text-sm font-bold text-stone-900">Phiếu giao việc</h3>
        <WorkOrderEditor key={farm.id} order={order} markdown={markdown} onChange={onOrder} />
      </section>
    </Dock>
  );
}
