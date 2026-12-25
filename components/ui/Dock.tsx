import { X } from "lucide-react";
import type { ReactNode } from "react";

interface Props {
  title: string;
  wide?: boolean;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
}

/** Khung bên phải (máy tính) hoặc tấm trượt dưới đáy (điện thoại). */
export function Dock({ title, wide, onClose, children, footer }: Props) {
  return (
    <aside
      aria-label={title}
      className={`glass absolute inset-x-2 bottom-2 z-30 flex h-[55dvh] flex-col md:inset-x-auto md:bottom-auto md:right-4 md:top-4 md:h-auto md:max-h-[calc(100dvh-2rem)] ${
        wide ? "md:w-[26rem]" : "md:w-[22rem]"
      }`}
    >
      <header className="flex items-center justify-between gap-3 border-b border-orange-900/10 py-3 pl-4 pr-3">
        <h2 className="min-w-0 break-words text-base font-bold text-stone-900">{title}</h2>
        <button type="button" className="icon-btn" onClick={onClose} aria-label="Đóng">
          <X className="h-4 w-4" />
        </button>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto p-4">{children}</div>
      {footer && <footer className="border-t border-orange-900/10 p-3">{footer}</footer>}
    </aside>
  );
}
