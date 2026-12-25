"use client";

import { Plus, Trash2 } from "lucide-react";
import { useId, useState, type FormEvent } from "react";
import type { WorkOrder } from "@/types/farm";
import { CopyButton } from "./CopyButton";

interface Props {
  order: WorkOrder;
  /** Mục .md của farm này, để dán cho agent. */
  markdown: string;
  onChange: (order: WorkOrder) => void;
}

// File .md quy ước mỗi trường nằm trên một dòng.
const oneLine = (text: string) => text.replace(/\s*\n\s*/g, " ");

export function WorkOrderEditor({ order, markdown, onChange }: Props) {
  const id = useId();
  const [draft, setDraft] = useState("");

  const addTask = (e: FormEvent) => {
    e.preventDefault();
    const text = draft.trim();
    if (!text) return;
    onChange({ ...order, tasks: [...order.tasks, { text, done: false }] });
    setDraft("");
  };

  return (
    <div className="space-y-3">
      <div>
        <label className="label" htmlFor={`${id}-goal`}>
          Mục tiêu
        </label>
        <textarea
          id={`${id}-goal`}
          rows={2}
          className="field resize-none leading-snug"
          value={order.goal}
          placeholder="Farm này cần đạt được gì?"
          onChange={(e) => onChange({ ...order, goal: oneLine(e.target.value) })}
        />
      </div>
      <div>
        <label className="label" htmlFor={`${id}-criteria`}>
          Tiêu chí xong
        </label>
        <textarea
          id={`${id}-criteria`}
          rows={2}
          className="field resize-none leading-snug"
          value={order.criteria}
          placeholder="Khi nào thì coi là xong?"
          onChange={(e) => onChange({ ...order, criteria: oneLine(e.target.value) })}
        />
      </div>

      <div>
        <p className="label">Việc cần làm</p>
        <ul className="space-y-0.5">
          {order.tasks.map((task, i) => (
            <li key={i} className="group flex items-start gap-1">
              <label className="flex flex-1 cursor-pointer items-start gap-2.5 rounded-lg px-1 py-1.5 text-sm leading-snug hover:bg-orange-50">
                <input
                  type="checkbox"
                  checked={task.done}
                  className="mt-0.5 h-4 w-4 shrink-0 accent-red-600"
                  onChange={() =>
                    onChange({
                      ...order,
                      tasks: order.tasks.map((t, j) => (j === i ? { ...t, done: !t.done } : t)),
                    })
                  }
                />
                <span className={task.done ? "text-stone-500 line-through" : "text-stone-800"}>
                  {task.text}
                </span>
              </label>
              <button
                type="button"
                className="icon-btn md:opacity-0 md:focus-visible:opacity-100 md:group-hover:opacity-100"
                aria-label={`Xoá việc: ${task.text}`}
                onClick={() => onChange({ ...order, tasks: order.tasks.filter((_, j) => j !== i) })}
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </li>
          ))}
        </ul>
        <form onSubmit={addTask} className="mt-2 flex gap-2">
          <input
            className="field"
            value={draft}
            aria-label="Việc mới"
            placeholder="Giao thêm việc"
            onChange={(e) => setDraft(e.target.value)}
          />
          <button type="submit" className="btn-soft" aria-label="Thêm việc" disabled={!draft.trim()}>
            <Plus className="h-4 w-4" />
          </button>
        </form>
      </div>

      <CopyButton text={markdown} label="Copy phiếu này" className="btn-soft w-full" />
    </div>
  );
}
