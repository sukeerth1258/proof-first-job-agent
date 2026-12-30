"use client";
import { Check, ChevronDown, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import { cx, plural } from "@/lib/format";
import { Sheet } from "./dialog";
import { Hold } from "./hold";
import { Button, buttonClass } from "./ui";

export interface Picked { id: string; title: string; sub?: string; /** What the tray needs to know to offer the right actions. */ more?: Record<string, string> }
interface Store { items: Picked[]; has: (id: string) => boolean; toggle: (i: Picked) => void; setMany: (i: Picked[], on: boolean) => void; clear: () => void }
const Ctx = createContext<Store | null>(null);
export const useSelection = () => { const c = useContext(Ctx); if (!c) throw new Error("Selection needs its provider"); return c; };

/** Keeps what's been picked while the list behind it is searched, filtered or paged. */
export function Selection({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<Picked[]>([]);
  const toggle = useCallback((i: Picked) => setItems((l) => (l.some((x) => x.id === i.id) ? l.filter((x) => x.id !== i.id) : [...l, i])), []);
  const setMany = useCallback((m: Picked[], on: boolean) => setItems((l) => { const ids = new Set(m.map((x) => x.id)), rest = l.filter((x) => !ids.has(x.id)); return on ? [...rest, ...m] : rest; }), []);
  const store = useMemo<Store>(() => { const ids = new Set(items.map((i) => i.id)); return { items, has: (id) => ids.has(id), toggle, setMany, clear: () => setItems([]) }; }, [items, toggle, setMany]);
  return <Ctx value={store}>{children}</Ctx>;
}
const BOX = "grid size-6 shrink-0 place-items-center rounded-[8px_8px_8px_3px] border transition-colors";
export function Pick({ item, className }: { item: Picked; className?: string }) {
  const s = useSelection(), on = s.has(item.id);
  return (
    <label className={cx("-m-2.5 cursor-pointer p-2.5", className)}>
      <input type="checkbox" className="peer sr-only" checked={on} onChange={() => s.toggle(item)} aria-label={`Select ${item.title}${item.sub ? `, ${item.sub}` : ""}`} />
      <span aria-hidden="true" className={cx(BOX, "peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-(--ring)", on ? "border-accent bg-accent text-on-accent" : "border-line-strong text-transparent hover:border-current hover:text-soft")}><Check size={15} strokeWidth={3} /></span>
    </label>
  );
}
export function PickAll({ items, noun = "all on this page" }: { items: Picked[]; noun?: string }) {
  const s = useSelection(), n = items.filter((i) => s.has(i.id)).length, all = !!items.length && n === items.length;
  if (!items.length) return null;
  return (
    <label className="small inline-flex cursor-pointer items-center gap-3 text-soft hover:text-ink">
      <input type="checkbox" className="peer sr-only" checked={all} ref={(el) => { if (el) el.indeterminate = n > 0 && !all; }} onChange={() => s.setMany(items, !all)} />
      <span aria-hidden="true" className={cx(BOX, "peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-(--ring)", n ? "border-accent bg-accent text-on-accent" : "border-line-strong")}>{all ? <Check size={15} strokeWidth={3} /> : n ? <span className="h-0.5 w-3 rounded bg-current" /> : null}</span>
      {all ? "Clear these" : `Select ${noun}`}
    </label>
  );
}

export interface TrayAction {
  label: string; icon?: ReactNode; tone?: "solid" | "soft" | "alarm";
  /** Return undefined to say it didn't work: the selection stays. */
  run: (items: Picked[]) => Promise<unknown>;
  /** For anything that can't be taken back. Asks first, with a hold. */
  sensitive?: { title: (n: number) => string; ask: string; yes: string; hold: string };
  max?: number; keep?: boolean;
}
/** The picked things pile up here. Take one out, clear the pile, or act on all of it. */
export function Tray({ noun, many, actions, children }: { noun: string; many?: string; actions: TrayAction[]; children?: ReactNode }) {
  const s = useSelection(), n = s.items.length, [open, setOpen] = useState(false), [asking, setAsking] = useState<TrayAction | null>(null), [busy, setBusy] = useState<string | null>(null);
  const go = async (a: TrayAction) => {
    setBusy(a.label);
    const r = await a.run(s.items);
    setBusy(null);
    if (r !== undefined) { setAsking(null); setOpen(false); if (!a.keep) s.clear(); }
    return r;
  };
  const top = s.items.slice(-4);
  return (
    <>
      {n > 0 && <div className="h-32 max-md:h-44" aria-hidden="true" />}
      <AnimatePresence>
        {n > 0 && (
          <motion.section data-tray aria-label="Selected" initial={{ y: 90, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 90, opacity: 0, transition: { duration: 0.18 } }} transition={{ type: "spring", stiffness: 380, damping: 34 }}
            className="no-print fixed inset-x-3 bottom-[calc(4.9rem+env(safe-area-inset-bottom))] z-40 mx-auto max-w-3xl md:inset-x-6 md:bottom-6">
            <AnimatePresence>
              {open && (
                <motion.ul initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 12, transition: { duration: 0.12 } }} className="glass-strong fold-sm scroll-quiet mb-2 max-h-[min(20rem,45dvh)] overflow-y-auto p-2">
                  {s.items.map((i) => (
                    <li key={i.id} className="flex items-center gap-3 rounded-xl px-3 py-1.5 hover:bg-wash"><span className="min-w-0 flex-1 truncate">{i.title}{i.sub && <span className="text-soft">, {i.sub}</span>}</span>
                      <button type="button" aria-label={`Take out ${i.title}`} onClick={() => s.toggle(i)} className={buttonClass({ tone: "quiet", size: "icon-sm" })}><X size={16} /></button></li>
                  ))}
                </motion.ul>
              )}
            </AnimatePresence>
            <div className="glass-strong flex flex-wrap items-center gap-x-4 gap-y-3 rounded-[24px] p-2.5 pl-4 max-md:pb-3.5 md:flex-nowrap">
              <button type="button" aria-expanded={open} onClick={() => setOpen((o) => !o)} className="flex min-h-11 items-center gap-3 rounded-xl text-left focus-visible:rounded-xl max-md:flex-1">
                <span aria-hidden="true" className="relative h-11 w-14 shrink-0">
                  <AnimatePresence initial={false}>
                    {top.map((i, k) => { const d = top.length - 1 - k; return (
                      <motion.span key={i.id} initial={{ y: -46, rotate: 14, opacity: 0 }} animate={{ y: d * -2.5, x: d * 6, rotate: -7 + d * 6, opacity: 1 }} exit={{ y: -38, opacity: 0, rotate: 16 }} transition={{ type: "spring", stiffness: 420, damping: 26 }}
                        className="absolute left-0 top-0 grid h-11 w-9 place-items-center rounded-[8px_8px_8px_3px] border border-line-strong bg-paper font-display text-lg shadow-[0_6px_14px_-8px_var(--shade)]" style={{ zIndex: 10 - d }}>{i.title.trim()[0]?.toUpperCase()}</motion.span>
                    ); })}
                  </AnimatePresence>
                </span>
                <span className="font-semibold whitespace-nowrap" aria-live="polite"><span className="tnum">{plural(n, noun, many)}</span></span>
                <ChevronDown size={17} className={cx("text-soft transition-transform", !open && "rotate-180")} aria-hidden="true" />
              </button>
              <div className="flex flex-wrap items-center gap-2 max-md:order-last max-md:basis-full md:flex-1 md:justify-end">
                {children}
                {actions.map((a) => { const over = a.max !== undefined && n > a.max; return <Button key={a.label} size="sm" tone={a.tone ?? "soft"} icon={a.icon} busy={busy === a.label} disabled={!!busy || over} title={over ? `${a.max} at a time` : undefined} onClick={() => (a.sensitive ? setAsking(a) : void go(a))}>{a.label}</Button>; })}
              </div>
              <Button size="sm" tone="quiet" onClick={() => { setOpen(false); s.clear(); }}>Clear</Button>
            </div>
          </motion.section>
        )}
      </AnimatePresence>
      <Sheet open={!!asking && n > 0} onClose={() => setAsking(null)} title={asking?.sensitive?.title(n) ?? ""} lead={asking?.sensitive?.ask}>
        {asking?.sensitive && <><ul className="mb-5 max-h-48 list-disc space-y-1 overflow-y-auto pl-5 text-soft">{s.items.map((i) => <li key={i.id}>{i.title}{i.sub ? `, ${i.sub}` : ""}</li>)}</ul>
          <Hold alarm={asking.tone === "alarm"} label={asking.sensitive.hold} ask={asking.sensitive.ask} yes={asking.sensitive.yes} onConfirm={() => go(asking)} /></>}
      </Sheet>
    </>
  );
}
