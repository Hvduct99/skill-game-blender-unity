"use client";

import { useState, type FormEvent } from "react";
import { ACCENTS, BUILDINGS } from "@/data/farms";
import type { Accent, BuildingType, Farm, NewFarmInput } from "@/types/farm";
import { Dock } from "./Dock";

interface Props {
  farms: Farm[];
  onSubmit: (input: NewFarmInput) => void;
  onClose: () => void;
}

export function AddFarmForm({ farms, onSubmit, onClose }: Props) {
  const [form, setForm] = useState<NewFarmInput>({
    name: "",
    role: "",
    input: "",
    output: "",
    building: "hub",
    accent: "red",
    inputFrom: null,
    outputTo: null,
  });
  const [error, setError] = useState("");

  const set = <K extends keyof NewFarmInput>(key: K, value: NewFarmInput[K]) =>
    setForm((f) => ({ ...f, [key]: value }));

  // Nối với farm nào thì gợi ý luôn loại dữ liệu của farm đó, nếu ô còn trống.
  const connect = (side: "inputFrom" | "outputTo", id: string) => {
    const other = farms.find((f) => f.id === id);
    setForm((f) => ({
      ...f,
      [side]: other?.id ?? null,
      ...(side === "inputFrom" && !f.input.trim() && other ? { input: other.output } : {}),
      ...(side === "outputTo" && !f.output.trim() && other ? { output: other.input } : {}),
    }));
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const clean = {
      ...form,
      name: form.name.trim(),
      role: form.role.trim(),
      input: form.input.trim(),
      output: form.output.trim(),
    };
    if (!clean.name || !clean.role || !clean.input || !clean.output) {
      setError("Điền đủ tên, nhiệm vụ, input và output rồi thêm lại.");
      return;
    }
    if (farms.some((f) => f.name.toLowerCase() === clean.name.toLowerCase())) {
      setError(`Đã có farm tên "${clean.name}". Đặt tên khác để phiếu giao việc không bị lẫn.`);
      return;
    }
    onSubmit(clean);
  };

  const text = (key: "name" | "role" | "input" | "output", label: string, placeholder: string) => (
    <div>
      <label className="label" htmlFor={`new-${key}`}>
        {label}
      </label>
      <input
        id={`new-${key}`}
        className="field"
        required
        maxLength={key === "name" ? 32 : 120}
        value={form[key]}
        placeholder={placeholder}
        autoFocus={key === "name"}
        onChange={(e) => set(key, e.target.value)}
      />
    </div>
  );

  const connection = (side: "inputFrom" | "outputTo", label: string) => (
    <div>
      <label className="label" htmlFor={`new-${side}`}>
        {label}
      </label>
      <select
        id={`new-${side}`}
        className="field"
        value={form[side] ?? ""}
        onChange={(e) => connect(side, e.target.value)}
      >
        <option value="">Không nối</option>
        {farms.map((f) => (
          <option key={f.id} value={f.id}>
            {f.name}
          </option>
        ))}
      </select>
    </div>
  );

  return (
    <Dock title="Thêm nhà máy" onClose={onClose}>
      <form onSubmit={submit} className="space-y-3">
        {text("name", "Tên", "Ví dụ: Trạm Dịch Thuật")}
        {text("role", "Nhiệm vụ", "Farm này làm gì?")}

        <div className="space-y-3 rounded-xl bg-orange-50 p-3">
          {connection("inputFrom", "Nhận ống từ")}
          {text("input", "Input", "Ví dụ: Bản nháp (Markdown)")}
        </div>
        <div className="space-y-3 rounded-xl bg-red-50 p-3">
          {connection("outputTo", "Nối ống tới")}
          {text("output", "Output", "Ví dụ: Bản dịch tiếng Anh")}
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="label" htmlFor="new-building">
              Kiểu công trình
            </label>
            <select
              id="new-building"
              className="field"
              value={form.building}
              onChange={(e) => set("building", e.target.value as BuildingType)}
            >
              {Object.entries(BUILDINGS)
                // Studio là công trình riêng của Blender Hub.
                .filter(([value]) => value !== "studio")
                .map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </div>
          <fieldset>
            <legend className="label">Màu: {ACCENTS[form.accent].label}</legend>
            <div className="flex gap-2 py-1">
              {(Object.keys(ACCENTS) as Accent[]).map((accent) => (
                <label key={accent} className="cursor-pointer" title={ACCENTS[accent].label}>
                  <input
                    type="radio"
                    name="accent"
                    className="peer sr-only"
                    aria-label={ACCENTS[accent].label}
                    checked={form.accent === accent}
                    onChange={() => set("accent", accent)}
                  />
                  <span
                    className="block h-7 w-7 rounded-full ring-offset-2 peer-checked:ring-2 peer-checked:ring-stone-800 peer-focus-visible:ring-2 peer-focus-visible:ring-red-600"
                    style={{ backgroundColor: ACCENTS[accent].base }}
                  />
                </label>
              ))}
            </div>
          </fieldset>
        </div>

        {error && (
          <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-900">
            {error}
          </p>
        )}
        <button type="submit" className="btn-primary w-full py-2.5">
          Thêm vào nông trại
        </button>
      </form>
    </Dock>
  );
}
