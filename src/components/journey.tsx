import Link from "next/link";
import { cx } from "@/lib/format";
import { EDGE } from "./seal";

/** How far your applications have got. The wax grows with the number at each stage. */
export function Journey({ stages, current }: { stages: { name: string; n: number; href: string }[]; current?: string }) {
  return (
    <ol className="relative grid before:absolute before:bg-line-strong max-md:gap-1 max-md:before:top-6 max-md:before:bottom-6 max-md:before:left-6 max-md:before:w-px md:auto-cols-fr md:grid-flow-col md:before:inset-x-[8%] md:before:top-[1.95rem] md:before:h-px">
      {stages.map((s) => { const r = s.n ? 22 + Math.min(26, Math.sqrt(s.n) * 7) : 9; return (
        <li key={s.name}><Link href={s.href} aria-current={current === s.name ? "true" : undefined} className="group relative flex items-center gap-4 rounded-2xl max-md:min-h-12 md:flex-col md:gap-1.5 md:text-center">
          <span className="relative grid size-12 shrink-0 place-items-center md:size-[3.9rem]"><svg viewBox="-50 -50 100 100" className="absolute inset-0" aria-hidden="true"><path d={EDGE} transform={`scale(${r / 48})`} fill={s.n ? "var(--seal-lit)" : "var(--paper)"} stroke={s.n ? "none" : "var(--line-strong)"} strokeWidth="5" className="transition-[filter] group-hover:brightness-110" /></svg>{s.n > 0 && <span className="tnum relative font-display text-[1.25rem] text-[#fff8ef]">{s.n}</span>}</span>
          <span className={cx("small transition-colors group-hover:text-ink", current === s.name ? "font-semibold text-ink underline decoration-gold decoration-2 underline-offset-[6px]" : s.n ? "text-ink" : "text-soft")}>{s.name}{!s.n && <span className="sr-only">, none</span>}</span>
        </Link></li>
      ); })}
    </ol>
  );
}
