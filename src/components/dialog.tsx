"use client";
import { X } from "lucide-react";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { cx } from "@/lib/format";
import { buttonClass, type Look } from "./ui";

/** A panel over the page. On phones it rises from the bottom edge. Focus, Escape and the backdrop come from the browser's own dialog. */
export function Sheet({ open, onClose, title, lead, children, foot, wide }: { open: boolean; onClose: () => void; title: string; lead?: ReactNode; children: ReactNode; foot?: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null), id = useId();
  useEffect(() => { const d = ref.current; if (!d) return; if (open && !d.open) d.showModal(); else if (!open && d.open) d.close(); }, [open]);
  return (
    <dialog ref={ref} className={cx("sheet", wide && "wide")} aria-labelledby={id} onClose={onClose} onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      {open && (
        <div className="pane glass-strong fold flex max-h-[inherit] flex-col">
          <header className="flex items-start gap-4 px-5 pt-5 pb-3 sm:px-7 sm:pt-6"><div className="min-w-0 flex-1"><h2 id={id} className="title">{title}</h2>{lead && <div className="mt-1 text-soft">{lead}</div>}</div>
            <button type="button" onClick={onClose} aria-label="Close" className={buttonClass({ tone: "quiet", size: "icon-sm" }, "-mr-2 -mt-1")}><X size={19} /></button></header>
          <div className="scroll-quiet min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pt-1 pb-6 sm:px-7">{children}</div>
          {foot && <footer className="flex flex-wrap items-center gap-2.5 border-t px-5 py-4 sm:px-7">{foot}</footer>}
        </div>
      )}
    </dialog>
  );
}
/** A button that opens a sheet. The contents are made fresh each time it opens. */
export function SheetButton({ label, title, lead, wide, children, tone, size, icon, className, ariaLabel }: Look & { label: ReactNode; title: string; lead?: ReactNode; wide?: boolean; className?: string; ariaLabel?: string; children: (close: () => void) => ReactNode }) {
  const [open, setOpen] = useState(false), close = () => setOpen(false);
  return <><button type="button" aria-label={ariaLabel} aria-haspopup="dialog" className={buttonClass({ tone, size }, className)} onClick={() => setOpen(true)}>{icon}{label}</button><Sheet open={open} onClose={close} title={title} lead={lead} wide={wide}>{children(close)}</Sheet></>;
}

/** A small panel attached to its button. */
export function Popup({ trigger, label, children, className, buttonClassName, align = "end" }: { trigger: ReactNode; label: string; children: (close: () => void) => ReactNode; className?: string; buttonClassName?: string; align?: "start" | "end" }) {
  const [open, setOpen] = useState(false), box = useRef<HTMLDivElement>(null), id = useId();
  useEffect(() => {
    if (!open) return;
    const away = (e: Event) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") { setOpen(false); box.current?.querySelector("button")?.focus(); } };
    document.addEventListener("pointerdown", away); document.addEventListener("focusin", away); document.addEventListener("keydown", key);
    return () => { document.removeEventListener("pointerdown", away); document.removeEventListener("focusin", away); document.removeEventListener("keydown", key); };
  }, [open]);
  return (
    // Solid, not glass: blur does nothing inside a header that is itself blurred, and the page would show through.
    <div ref={box} className="relative">
      <button type="button" aria-label={label} aria-expanded={open} aria-controls={open ? id : undefined} onClick={() => setOpen((o) => !o)} className={buttonClassName ?? buttonClass({ tone: "quiet", size: "icon" })}>{trigger}</button>
      {open && <div id={id} className={cx("glass-strong fold-sm absolute !bg-[light-dark(#fffaf3,#2b0c14)] top-[calc(100%+0.6rem)] z-50 max-h-[min(36rem,calc(100dvh-7rem))] w-[min(22rem,calc(100vw-2rem))] origin-top overflow-y-auto p-2 transition-[opacity,scale] duration-150 scroll-quiet starting:scale-95 starting:opacity-0", align === "end" ? "right-0" : "left-0", className)}>{children(() => setOpen(false))}</div>}
    </div>
  );
}
