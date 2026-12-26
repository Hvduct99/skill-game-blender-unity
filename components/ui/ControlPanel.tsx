"use client";

import {
  ChevronDown,
  ClipboardList,
  KeyRound,
  LocateFixed,
  Plus,
  RotateCw,
  Tractor,
  Waves,
  type LucideIcon,
} from "lucide-react";
import { ACCENTS } from "@/data/farms";
import type { Farm } from "@/types/farm";
import { StatusBadge } from "./StatusBadge";

interface Props {
  open: boolean;
  farms: Farm[];
  selectedId: string | null;
  tasksLeft: number;
  /** null khi chưa tải xong. */
  keyCount: number | null;
  autoRotate: boolean;
  flowing: boolean;
  onToggleOpen: () => void;
  onSelect: (id: string) => void;
  onAdd: () => void;
  onTasks: () => void;
  onKeys: () => void;
  onReset: () => void;
  onAutoRotate: () => void;
  onFlow: () => void;
}

function Toggle({
  icon: Icon,
  label,
  on,
  onClick,
}: {
  icon: LucideIcon;
  label: string;
  on: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      onClick={onClick}
      className="flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-sm font-medium text-stone-800 transition-colors hover:bg-orange-100/70"
    >
      <Icon className="h-4 w-4 text-orange-700" />
      <span className="flex-1 text-left">{label}</span>
      <span
        className={`h-5 w-9 rounded-full p-0.5 transition-colors ${on ? "bg-red-600" : "bg-stone-400"}`}
      >
        <span
          className={`block h-4 w-4 rounded-full bg-white transition-transform ${on ? "translate-x-4" : ""}`}
        />
      </span>
    </button>
  );
}

export function ControlPanel(props: Props) {
  const { open, farms } = props;
  const running = farms.filter((f) => f.status === "running").length;

  return (
    <section
      aria-label="Bảng điều khiển"
      className="glass absolute left-2 top-2 z-20 flex max-h-[calc(100dvh-1rem)] w-72 flex-col md:left-4 md:top-4 md:max-h-[calc(100dvh-2rem)]"
    >
      <button
        type="button"
        aria-expanded={open}
        onClick={props.onToggleOpen}
        className="flex items-center gap-3 rounded-2xl p-3 text-left"
      >
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-red-600 text-white">
          <Tractor className="h-5 w-5" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-base font-bold leading-tight text-stone-900">
            Nông Trại Agent
          </span>
          <span className="block text-xs text-stone-600">
            {farms.length} farm, {running} đang chạy
          </span>
        </span>
        <ChevronDown
          className={`h-4 w-4 text-stone-600 transition-transform ${open ? "rotate-180" : ""}`}
        />
        <span className="sr-only">{open ? "Thu gọn" : "Mở rộng"}</span>
      </button>

      {open && (
        <>
          <div className="space-y-2 px-3 pb-3">
            <button type="button" className="btn-primary w-full py-2.5" onClick={props.onAdd}>
              <Plus className="h-4 w-4" /> Thêm nhà máy
            </button>
            <button type="button" className="btn-soft w-full" onClick={props.onTasks}>
              <ClipboardList className="h-4 w-4" /> Giao việc
              <span className="font-medium">({props.tasksLeft} việc chưa xong)</span>
            </button>
            <button type="button" className="btn-soft w-full" onClick={props.onKeys}>
              <KeyRound className="h-4 w-4" /> Kho API key
              {props.keyCount !== null && <span className="font-medium">({props.keyCount} key)</span>}
            </button>
          </div>

          <ul className="min-h-[5rem] flex-1 overflow-y-auto border-t border-orange-900/10 p-2">
            {farms.map((farm) => (
              <li key={farm.id}>
                <button
                  type="button"
                  aria-current={farm.id === props.selectedId}
                  onClick={() => props.onSelect(farm.id)}
                  className={`flex w-full items-center gap-2.5 rounded-lg px-2 py-2 text-left transition-colors ${
                    farm.id === props.selectedId ? "bg-orange-100" : "hover:bg-orange-100/70"
                  }`}
                >
                  <span
                    className="h-3 w-3 shrink-0 rounded-[4px]"
                    style={{ backgroundColor: ACCENTS[farm.accent].base }}
                  />
                  <span className="min-w-0 flex-1 truncate text-sm font-medium text-stone-900">
                    {farm.name}
                  </span>
                  <StatusBadge status={farm.status} />
                </button>
              </li>
            ))}
          </ul>

          <div className="border-t border-orange-900/10 p-2">
            <button
              type="button"
              onClick={props.onReset}
              className="flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-sm font-medium text-stone-800 transition-colors hover:bg-orange-100/70"
            >
              <LocateFixed className="h-4 w-4 text-orange-700" /> Về toàn cảnh
            </button>
            <Toggle icon={RotateCw} label="Tự xoay" on={props.autoRotate} onClick={props.onAutoRotate} />
            <Toggle icon={Waves} label="Dòng dữ liệu chạy" on={props.flowing} onClick={props.onFlow} />
          </div>
        </>
      )}
    </section>
  );
}
