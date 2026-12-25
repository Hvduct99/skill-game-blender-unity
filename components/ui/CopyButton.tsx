"use client";

import { Check, Copy } from "lucide-react";
import { useState } from "react";

export function CopyButton({ text, label, className = "btn-soft" }: { text: string; label: string; className?: string }) {
  const [state, setState] = useState<"ready" | "copied" | "failed">("ready");

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setState("copied");
    } catch {
      setState("failed");
    }
    setTimeout(() => setState("ready"), 1800);
  };

  return (
    <button type="button" className={className} onClick={copy}>
      {state === "copied" ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
      <span aria-live="polite">
        {state === "copied" ? "Đã copy" : state === "failed" ? "Không copy được" : label}
      </span>
    </button>
  );
}
