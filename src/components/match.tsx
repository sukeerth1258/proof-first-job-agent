import { Check, Minus } from "lucide-react";
import type { ReactNode } from "react";
import type { Match } from "@/lib/matching";
import { cx } from "@/lib/format";
import { EDGE } from "./seal";

const SAYS = { strong: "Strong match", possible: "Possible match", stretch: "A stretch", unknown: "Not enough to go on" };
export function Score({ score, recommendation, size = 58, className, children }: { score: number | null; recommendation: Match["recommendation"]; size?: number; className?: string; children?: ReactNode }) {
  return (
    <span className={cx("inline-flex items-center gap-3", className)}>
      <span className="relative grid shrink-0 place-items-center" style={{ width: size, height: size }}>
        <svg viewBox="-54 -54 108 108" className="absolute inset-0 -rotate-90" aria-hidden="true"><path d={EDGE} fill="none" stroke="var(--line-strong)" strokeOpacity=".55" strokeWidth="5" />{score !== null && <path d={EDGE} fill="none" stroke="var(--accent)" strokeWidth="7" strokeLinecap="round" pathLength={100} strokeDasharray={`${score} 100`} />}</svg>
        <span className="tnum font-display leading-none" style={{ fontSize: size * 0.36 }}>{score ?? "?"}</span>
      </span>
      <span className="leading-tight"><span className="block font-semibold">{SAYS[recommendation]}</span><span className="sr-only">{score === null ? "No score" : `${score} out of 100`}</span>{children && <span className="small block text-soft">{children}</span>}</span>
    </span>
  );
}
/** Where the score comes from, part by part. */
export function MatchDetail({ m }: { m: Match }) {
  return (
    <div className="grid gap-6">
      <ul className="grid gap-3.5">{m.parts.map((p) => (
        <li key={p.key} className="grid gap-1">
          <div className="flex items-baseline justify-between gap-3"><span className="font-semibold">{p.label}</span><span className="small tnum text-soft">{p.score === null ? "left out" : `${p.score} of 100, counts for ${p.weight}%`}</span></div>
          <span className="h-1.5 overflow-hidden rounded-full bg-wash" aria-hidden="true">{p.score !== null && <span className="block h-full rounded-full bg-accent" style={{ width: `${p.score}%` }} />}</span>
          <p className="small text-soft">{p.explain}</p>
        </li>
      ))}</ul>
      {(m.matched.length > 0 || m.missing.length > 0) && (
        <div className="grid gap-4 sm:grid-cols-2">
          <div><h4 className="mb-2 font-semibold">You can show</h4>{m.matched.length ? <ul className="flex flex-wrap gap-1.5">{m.matched.map((s) => <li key={s.name} className="small inline-flex items-center gap-1 rounded-full bg-accent px-2.5 py-0.5 text-on-accent"><Check size={13} strokeWidth={3} aria-hidden="true" />{s.name}</li>)}</ul> : <p className="small text-soft">Nothing confirmed yet.</p>}</div>
          <div><h4 className="mb-2 font-semibold">Not in your proof vault</h4>{m.missing.length ? <ul className="flex flex-wrap gap-1.5">{m.missing.map((s) => <li key={s.name} className="small inline-flex items-center gap-1 rounded-full border border-dashed border-line-strong px-2.5 py-0.5 text-soft"><Minus size={13} aria-hidden="true" />{s.name}{!s.required && ", optional"}</li>)}</ul> : <p className="small text-soft">Nothing missing.</p>}</div>
        </div>
      )}
      {m.suggestions.length > 0 && <div><h4 className="mb-2 font-semibold">What would help</h4><ul className="list-disc space-y-1 pl-5 text-soft">{m.suggestions.map((s) => <li key={s}>{s}</li>)}</ul></div>}
    </div>
  );
}
