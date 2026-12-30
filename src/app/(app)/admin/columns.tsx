"use client";
import { useState } from "react";

/** One count per day. Hover, touch or arrow keys read a day out, and the same numbers sit in a table underneath. */
export function Columns({ title, unit, days }: { title: string; unit: [string, string]; days: { label: string; n: number }[] }) {
  const [at, setAt] = useState<number | null>(null), top = Math.max(4, ...days.map((d) => d.n)), step = top <= 4 ? 2 : Math.ceil(top / 2), max = step * 2, total = days.reduce((n, d) => n + d.n, 0), d = at === null ? null : days[at]!;
  const say = (n: number) => `${n} ${n === 1 ? unit[0] : unit[1]}`;
  return (
    <figure className="min-w-0">
      <figcaption className="grid"><span className="title-sm">{title}</span><span className="small text-soft" aria-live="polite">{d ? <><span className="font-semibold text-ink">{say(d.n)}</span>, {d.label}</> : `${say(total)} in 14 days`}</span></figcaption>
      <div className="mt-4 grid grid-cols-[1.75rem_minmax(0,1fr)] gap-x-2">
        <div className="small tnum relative h-32 text-right text-soft" aria-hidden="true">{[max, step, 0].map((v, i) => <span key={v} className="absolute right-0 -translate-y-1/2" style={{ top: `${i * 50}%` }}>{v}</span>)}</div>
        <div className="relative h-32" role="group" aria-label={`${title}, day by day`} onPointerLeave={() => setAt(null)}>
          {[0, 50, 100].map((t) => <span key={t} aria-hidden="true" className="absolute inset-x-0 border-t" style={{ top: `${t}%` }} />)}
          <div className="absolute inset-0 flex">{days.map((x, i) => (
            <button key={x.label} type="button" tabIndex={i === (at ?? days.length - 1) ? 0 : -1} aria-label={`${x.label}: ${say(x.n)}`} onPointerEnter={() => setAt(i)} onFocus={() => setAt(i)} onBlur={() => setAt(null)}
              onKeyDown={(e) => { const to = i + (e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0); if (to !== i && days[to]) { e.preventDefault(); (e.currentTarget.parentElement!.children[to] as HTMLElement).focus(); } }}
              className="group flex h-full flex-1 cursor-default items-end justify-center px-px"><span className={`block w-full max-w-6 rounded-t-[4px] bg-accent transition-opacity ${at !== null && at !== i ? "opacity-45" : ""}`} style={{ height: `${(x.n / max) * 100}%` }} /></button>
          ))}</div>
        </div>
        <span /><div className="small mt-1.5 flex justify-between text-soft" aria-hidden="true"><span>{days[0]?.label}</span><span>{days.at(-1)?.label}</span></div>
      </div>
      <details className="small mt-3"><summary className="link w-fit cursor-pointer">Show as a table</summary><table className="mt-2 w-full max-w-xs"><thead className="sr-only"><tr><th>Day</th><th>{unit[1]}</th></tr></thead><tbody>{days.map((x) => <tr key={x.label} className="border-b"><td className="py-1">{x.label}</td><td className="tnum py-1 text-right">{x.n}</td></tr>)}</tbody></table></details>
    </figure>
  );
}
