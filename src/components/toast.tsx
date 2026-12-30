"use client";
import { AlertTriangle, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, useTransition, type ReactNode } from "react";
import { cx } from "@/lib/format";
import { RpcError } from "@/lib/rpc";
import { SealMark, Working } from "./seal";

type State = "working" | "done" | "partial" | "failed";
export interface Toast { id: number; state: State; title: string; detail?: string; action?: { label: string; run?: () => void; href?: string }; until?: string }
type Put = (t: Omit<Toast, "id"> & { id?: number }) => number;
const Ctx = createContext<{ put: Put; drop: (id: number) => void } | null>(null);
export const useToast = () => { const c = useContext(Ctx); if (!c) throw new Error("Toasts need their provider"); return c; };

export function Toasts({ children }: { children: ReactNode }) {
  const [list, setList] = useState<Toast[]>([]), next = useRef(1), layer = useRef<HTMLOListElement>(null), latest = list.at(-1);
  const drop = useCallback((id: number) => setList((l) => l.filter((t) => t.id !== id)), []);
  const put = useCallback<Put>((t) => {
    const id = t.id ?? next.current++;
    setList((l) => (l.some((x) => x.id === id) ? l.map((x) => (x.id === id ? { ...t, id } : x)) : [...l.slice(-3), { ...t, id }]));
    return id;
  }, []);
  const api = useMemo(() => ({ put, drop }), [put, drop]);
  // Shown in the browser's top layer, so an open dialog doesn't cover them.
  useEffect(() => { const el = layer.current; if (!el?.showPopover || !latest) return; if (el.matches(":popover-open")) el.hidePopover(); el.showPopover(); }, [latest]);
  return (
    <Ctx value={api}>
      {children}
      <p className="sr-only" role="status">{latest && latest.state !== "failed" ? [latest.title, latest.detail].filter(Boolean).join(". ") : ""}</p>
      <p className="sr-only" role="alert">{latest?.state === "failed" ? [latest.title, latest.detail].filter(Boolean).join(". ") : ""}</p>
      <ol ref={layer} popover="manual" className="no-print pointer-events-none fixed inset-auto z-[70] m-0 grid gap-2.5 overflow-visible border-0 bg-transparent p-0 text-ink w-[min(23rem,calc(100vw-2rem))] max-md:inset-x-4 max-md:top-[4.6rem] md:bottom-[calc(1.5rem+var(--tray-room,0px))] md:left-6" aria-label="Notifications">
        <AnimatePresence initial={false}>{list.map((t) => <Item key={t.id} t={t} drop={drop} />)}</AnimatePresence>
      </ol>
    </Ctx>
  );
}
function Item({ t, drop }: { t: Toast; drop: (id: number) => void }) {
  const [left, setLeft] = useState<number | null>(null), [paused, setPaused] = useState(false);
  useEffect(() => {
    if (!t.until) return;
    const tick = () => { const s = Math.ceil((Date.parse(t.until!) - Date.now()) / 1000); if (s <= 0) drop(t.id); else setLeft(s); };
    const first = setTimeout(tick, 0), i = setInterval(tick, 250);
    return () => { clearTimeout(first); clearInterval(i); };
  }, [t.until, t.id, drop]);
  useEffect(() => {
    if (t.state === "working" || t.until || paused) return;
    const i = setTimeout(() => drop(t.id), t.state === "done" ? 5000 : 14_000);
    return () => clearTimeout(i);
  }, [t, paused, drop]);
  return (
    <motion.li layout initial={{ opacity: 0, y: 14, scale: 0.97 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, scale: 0.96, transition: { duration: 0.14 } }} transition={{ type: "spring", stiffness: 420, damping: 34 }}
      onPointerEnter={() => setPaused(true)} onPointerLeave={() => setPaused(false)} onFocus={() => setPaused(true)} onBlur={() => setPaused(false)}
      className="glass-strong fold-sm pointer-events-auto flex items-start gap-3 p-3.5">
      <span className={cx("mt-0.5", (t.state === "failed" || t.state === "partial") && "text-alarm")}>{t.state === "working" ? <Working size={22} /> : t.state === "done" ? <SealMark size={22} /> : <AlertTriangle size={20} aria-hidden="true" />}</span>
      <div className="min-w-0 flex-1">
        <p className="font-semibold leading-snug">{t.title}</p>
        {t.detail && <p className="small mt-0.5 text-soft [overflow-wrap:anywhere]">{t.detail}</p>}
        {t.action && (t.action.href ? <Link href={t.action.href} onClick={() => drop(t.id)} className="link small mt-1.5 inline-block font-semibold">{t.action.label}</Link>
          : <button type="button" onClick={() => { t.action!.run?.(); drop(t.id); }} className="link small mt-1.5 font-semibold tnum">{t.action.label}{left !== null && ` (${left}s)`}</button>)}
      </div>
      {t.state !== "working" && <button type="button" onClick={() => drop(t.id)} aria-label="Dismiss" className="-m-1.5 rounded-full p-1.5 text-soft hover:bg-wash"><X size={16} /></button>}
    </motion.li>
  );
}

export interface ActOptions<T> { working?: string; done?: string | ((r: T) => string | Partial<Omit<Toast, "id">> | null); then?: (r: T) => void; stay?: boolean }
/** Runs a real operation and reports what really happened: working, then done, partly done, or failed and why. */
export function useAct() {
  const { put, drop } = useToast(), router = useRouter(), [refreshing, refresh] = useTransition(), [running, setRunning] = useState(0);
  const act = useCallback(async <T,>(run: () => Promise<T>, o: ActOptions<T> = {}): Promise<T | undefined> => {
    let id: number | undefined;
    // Quick work doesn't need announcing.
    const slow = o.working ? setTimeout(() => { id = put({ state: "working", title: o.working! }); }, 350) : undefined;
    setRunning((n) => n + 1);
    try {
      const r = await run();
      clearTimeout(slow);
      const said = typeof o.done === "function" ? o.done(r) : o.done;
      if (said) put({ state: "done", title: "", ...(typeof said === "string" ? { title: said } : said), id }); else if (id) drop(id);
      o.then?.(r);
      if (!o.stay) refresh(() => router.refresh());
      return r;
    } catch (e) {
      clearTimeout(slow);
      const x = e as RpcError;
      if (x.code !== "signed_out") put({ id, state: "failed", title: x instanceof RpcError ? x.message : "Something went wrong in the page. Reload it and try again.", action: x.code === "out_of_credits" ? { label: "See your plan", href: "/billing" } : x.code === "budget_reached" ? { label: "Change your spending limit", href: "/billing" } : undefined });
      if (!(x instanceof RpcError)) console.error(e);
      return undefined;
    } finally { setRunning((n) => n - 1); }
  }, [put, drop, router]);
  return { act, busy: running > 0, refreshing };
}
