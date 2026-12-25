import { STATUSES } from "@/data/farms";
import type { FarmStatus } from "@/types/farm";

const PILL: Record<FarmStatus, string> = {
  idle: "bg-stone-100 text-stone-700",
  running: "bg-orange-100 text-orange-900",
  completed: "bg-green-100 text-green-900",
};

export const STATUS_DOT: Record<FarmStatus, string> = {
  idle: "bg-stone-400",
  running: "animate-pulse bg-orange-500",
  completed: "bg-green-600",
};

export function StatusBadge({ status }: { status: FarmStatus }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-semibold leading-4 ${PILL[status]}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${STATUS_DOT[status]}`} />
      {STATUSES[status]}
    </span>
  );
}
