"use client";
import Link from "next/link";
import type { Warning } from "@/lib/checks";
import { counted, listOf, plural } from "@/lib/format";
import { focusSpot } from "./paper";
import { Heading, Pane } from "./ui";

/** What the proof vault can't back up, with a way to each line. Used beside the resume and the letter while they're edited. */
export function Backing({ problems: all, onStale, says }: { problems: Warning[]; onStale?: (claimId: string) => void; says: string }) {
  // One line can be wrong in more than one way. It's still one line to fix.
  const lines = new Map<string, Warning & { whys: string[] }>();
  for (const p of all) { const k = p.at ?? p.text, had = lines.get(k); if (had) { had.whys.push(p.why); had.stale ??= p.stale; } else lines.set(k, { ...p, whys: [p.why] }); }
  const problems = [...lines.values()];
  return (
    <Pane level="glass-strong" aria-live="polite"><Heading>{problems.length ? `${counted(problems.length, "line")} we can’t back up` : "Every line is backed up"}</Heading>
      {problems.length ? <><ul className="grid gap-4">{problems.slice(0, 8).map((p, i) => (
        <li key={i} className="grid gap-1"><p className="[overflow-wrap:anywhere]">“{p.text.slice(0, 110)}{p.text.length > 110 && "…"}”</p><p className="small text-alarm">{p.where}: {listOf(p.whys)}.</p>
          <p className="flex flex-wrap gap-x-4"><button type="button" className="link small" onClick={() => focusSpot(p.at!)}>Show me</button>{p.stale && onStale && <button type="button" className="link small" onClick={() => onStale(p.stale!)}>Use what the vault says</button>}</p></li>
      ))}</ul>
        {problems.length > 8 && <p className="small mt-4 text-soft">And {plural(problems.length - 8, "more line")}.</p>}
        <p className="small mt-5 border-t pt-4 text-soft">Change the wording, or <Link href="/proof" className="link">confirm it in your proof vault</Link>. An application can’t be approved while a line is unsupported.</p></> : <p className="text-soft">{says}</p>}</Pane>
  );
}
