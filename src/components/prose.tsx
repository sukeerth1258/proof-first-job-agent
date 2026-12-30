import type { ReactNode } from "react";

/** Lays out plain text: bullets become lists, short lines on their own become headings. Nothing in it is ever treated as markup. */
export function Prose({ text, className }: { text: string; className?: string }) {
  const out: ReactNode[] = []; let list: string[] = [];
  const flush = () => { if (list.length) out.push(<ul key={out.length} className="list-disc space-y-1.5 pl-5 marker:text-soft">{list.map((x, i) => <li key={i}>{x}</li>)}</ul>); list = []; };
  const lines = text.split("\n").map((l) => l.trim());
  lines.forEach((l, i) => {
    const bullet = l.match(/^[•\-–*]\s+(.+)/);
    if (bullet) return void list.push(bullet[1]!);
    flush();
    if (!l) return;
    const next = lines.slice(i + 1).find(Boolean), heading = l.length < 70 && !/[.,;!]$/.test(l) && !!next && (next.length > l.length || /^[•\-–*]\s/.test(next));
    out.push(heading ? <h3 key={out.length} className="title-sm pt-3">{l.replace(/:$/, "")}</h3> : <p key={out.length}>{l}</p>);
  });
  flush();
  return <div className={className ?? "grid max-w-[70ch] gap-3.5 [overflow-wrap:anywhere]"}>{out}</div>;
}
