"use client";

import { ChevronDown, Download } from "lucide-react";
import type { Farm, FarmLink, WorkOrder } from "@/types/farm";
import { EMPTY_ORDER, serializeAll, serializeOrder } from "@/lib/workOrder";
import { CopyButton } from "./CopyButton";
import { Dock } from "./Dock";
import { StatusBadge } from "./StatusBadge";
import { WorkOrderEditor } from "./WorkOrderEditor";

interface Props {
  farms: Farm[];
  links: FarmLink[];
  orders: Record<string, WorkOrder>;
  preamble: string;
  /** Mục trong file .md có tên không trùng farm nào. */
  unmatched: string[];
  onOrder: (farmId: string, order: WorkOrder) => void;
  onClose: () => void;
}

export function TaskBoard({ farms, links, orders, preamble, unmatched, onOrder, onClose }: Props) {
  const markdown = serializeAll(preamble, farms, links, orders);

  const download = () => {
    const url = URL.createObjectURL(new Blob([markdown], { type: "text/markdown;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "GIAO_VIEC.md";
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <Dock
      title="Giao việc"
      wide
      onClose={onClose}
      footer={
        <div className="grid grid-cols-2 gap-2">
          <CopyButton text={markdown} label="Copy tất cả" />
          <button type="button" className="btn-primary" onClick={download}>
            <Download className="h-4 w-4" /> Tải file .md
          </button>
        </div>
      }
    >
      <p className="text-sm leading-relaxed text-stone-700">
        Nội dung lấy từ file GIAO_VIEC.md. Sửa ở đây chỉ giữ tới khi tải lại trang. Muốn giữ luôn thì
        tải file .md về rồi chép đè file cũ.
      </p>
      {unmatched.length > 0 && (
        <p className="mt-3 rounded-lg bg-red-50 p-3 text-sm text-red-900">
          Có mục trong file không trùng tên farm nào: {unmatched.join(", ")}. Các mục này sẽ không có
          trong file tải về.
        </p>
      )}
      <div className="mt-4 space-y-2">
        {farms.map((farm, i) => {
          const order = orders[farm.id] ?? EMPTY_ORDER;
          const done = order.tasks.filter((t) => t.done).length;
          return (
            <details key={farm.id} open={i === 0} className="group/card rounded-xl bg-white/80">
              <summary className="flex cursor-pointer list-none items-center gap-2 rounded-xl px-3 py-2.5 hover:bg-orange-50 [&::-webkit-details-marker]:hidden">
                <span className="min-w-0 flex-1 truncate text-sm font-bold text-stone-900">
                  {farm.name}
                </span>
                <span className="text-xs tabular-nums text-stone-600">
                  {order.tasks.length ? `${done}/${order.tasks.length} việc` : "chưa có việc"}
                </span>
                <StatusBadge status={farm.status} />
                <ChevronDown className="h-4 w-4 text-stone-500 transition-transform group-open/card:rotate-180" />
              </summary>
              <div className="px-3 pb-3 pt-1">
                <WorkOrderEditor
                  order={order}
                  markdown={serializeOrder(farm, order, farms, links)}
                  onChange={(next) => onOrder(farm.id, next)}
                />
              </div>
            </details>
          );
        })}
      </div>
    </Dock>
  );
}
