"use client";
import { useEffect, useId, useRef, useState } from "react";
import { cx } from "@/lib/format";
import { EDGE, TICK, Working } from "./seal";
import { Button } from "./ui";

type Phase = "idle" | "holding" | "working" | "done";
export interface HoldProps {
  label: string;
  /** Said before the second press, for anyone confirming without holding. */
  ask: string; yes: string;
  done?: string; ms?: number; disabled?: boolean; alarm?: boolean; className?: string;
  /** Return undefined to say it didn't work. */
  onConfirm: () => Promise<unknown>;
}

/** Press the seal into the wax to confirm. Let go early and nothing happens. */
export function Hold({ label, ask, yes, done = "Done", ms = 1100, disabled, alarm, className, onConfirm }: HoldProps) {
  const [phase, setPhase] = useState<Phase>("idle"), [plain, setPlain] = useState(false), hint = useId(), alive = useRef(true);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => { alive.current = true; return () => { alive.current = false; clearTimeout(timer.current); }; }, []);
  const confirm = async () => {
    setPhase("working"); setPlain(false);
    const worked = (await onConfirm()) !== undefined;
    if (alive.current) setPhase(worked ? "done" : "idle");
  };
  const start = () => { if (phase !== "idle" || disabled) return; setPhase("holding"); timer.current = setTimeout(() => { navigator.vibrate?.(18); void confirm(); }, ms); };
  const stop = () => { if (phase !== "holding") return; clearTimeout(timer.current); setPhase("idle"); };
  const pressed = phase === "holding", settled = phase === "working" || phase === "done";
  const text = { idle: label, holding: "Keep holding", working: "Working", done }[phase];
  return (
    <div className={cx("grid justify-items-start gap-1.5", className)}>
      <button type="button" data-hold={phase} aria-disabled={disabled || settled || undefined} aria-describedby={hint}
        onPointerDown={(e) => { if (e.button === 0) start(); }} onPointerUp={stop} onPointerLeave={stop} onPointerCancel={stop} onBlur={stop} onContextMenu={(e) => e.preventDefault()}
        onKeyDown={(e) => { if (e.key === " " || e.key === "Enter") { e.preventDefault(); if (!e.repeat) start(); } }} onKeyUp={(e) => { if (e.key === " " || e.key === "Enter") { e.preventDefault(); stop(); } }}
        className={cx("group flex min-h-16 touch-none items-center gap-4 rounded-full py-1.5 pl-1.5 pr-7 text-left font-semibold select-none [-webkit-touch-callout:none] focus-visible:rounded-full",
          alarm ? "border border-current text-alarm" : "border border-line-strong bg-glass-strong text-ink", disabled && "opacity-50", !disabled && phase === "idle" && "hover:border-current")}>
        <svg viewBox="-60 -60 120 120" className="size-[3.6rem] shrink-0" aria-hidden="true">
          <g className="transition-transform duration-300 ease-out motion-reduce:transition-none" style={{ transform: pressed ? "scale(.86) rotate(-6deg)" : settled ? "scale(.94) rotate(-6deg)" : "none" }}>
            <path d={EDGE} fill={alarm ? "#97182b" : "var(--seal-lit)"} />
            <circle r="31" fill="none" stroke="#210a12" strokeOpacity=".3" strokeWidth="2.6" /><circle r="32.4" fill="none" stroke="#f0ccd3" strokeOpacity=".5" strokeWidth="1.2" />
            <path d={TICK} fill="none" stroke="#fff8ef" strokeWidth="7" strokeLinecap="round" strokeLinejoin="round" pathLength={100} strokeDasharray="100" style={{ strokeDashoffset: phase === "done" ? 0 : 100, transition: "stroke-dashoffset 320ms cubic-bezier(.22,.8,.24,1)" }} />
          </g>
          {/* The ring fills for exactly as long as the hold takes. */}
          <circle r="55" fill="none" stroke="var(--line-strong)" strokeOpacity=".5" strokeWidth="3" />
          <circle r="55" fill="none" stroke={alarm ? "currentColor" : "var(--gold)"} strokeWidth="5" strokeLinecap="round" pathLength={100} strokeDasharray="100" transform="rotate(-90)"
            style={{ strokeDashoffset: pressed || settled ? 0 : 100, transition: pressed ? `stroke-dashoffset ${ms}ms linear` : "stroke-dashoffset 180ms ease-out" }} />
        </svg>
        <span className="flex items-center gap-2.5 leading-tight">{phase === "working" && <Working />}{text}</span>
      </button>
      <span className="sr-only" role="status">{phase === "holding" ? "Keep holding" : phase === "working" ? "Working" : phase === "done" ? done : ""}</span>
      <p id={hint} className="sr-only">Press and hold for about a second, or use the button below to confirm without holding.</p>
      {!settled && (plain
        ? <div className="mt-1 grid gap-3 rounded-[4px_14px_14px_4px] border-l-[3px] border-gold bg-wash px-4 py-3"><p>{ask}</p><div className="flex flex-wrap gap-2"><Button tone={alarm ? "alarm" : "solid"} size="sm" onClick={() => void confirm()} autoFocus>{yes}</Button><Button tone="quiet" size="sm" onClick={() => setPlain(false)}>Not yet</Button></div></div>
        : <button type="button" disabled={disabled} onClick={() => setPlain(true)} className="link small ml-5 text-soft disabled:opacity-50">Confirm without holding</button>)}
    </div>
  );
}
