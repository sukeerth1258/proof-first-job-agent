"use client";
import { Copy, FileDown, Trash2 } from "lucide-react";
import Link from "next/link";
import { plural } from "@/lib/format";
import { download, rpc } from "@/lib/rpc";
import { Pick, PickAll, Tray, type Picked } from "./selection";
import { useAct } from "./toast";
import { Button } from "./ui";
import { When } from "./when";

export interface ShelfItem { id: string; title: string; job: string | null; company: string | null; about: string; at: string }
/** Resumes or letters: what each is for, and what to do with several at once. */
export function Shelf({ kind, items }: { kind: "resume" | "letter"; items: ShelfItem[] }) {
  const { act } = useAct(), noun = kind === "resume" ? "resume" : "letter", item = (x: ShelfItem): Picked => ({ id: x.id, title: x.title, sub: x.company ?? undefined });
  return (
    <>
      <div className="mb-3 px-1"><PickAll items={items.map(item)} noun={`every ${noun}`} /></div>
      <ul className="glass fold divide-y">{items.map((x) => (
        <li key={x.id} className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-start gap-x-4 px-4 py-5 sm:px-6">
          <Pick item={item(x)} className="mt-0.5" />
          <div className="min-w-0"><h2 className="title-sm [overflow-wrap:anywhere]"><Link href={`/${kind}s/${x.id}`} className="underline-offset-4 hover:underline">{x.title}</Link></h2><p>{x.job ? <>For {x.job}{x.company && <span className="text-soft"> at {x.company}</span>}</> : "For any job"}</p><p className="small text-soft">{x.about}, changed <When at={x.at} /></p></div>
          <Button tone="quiet" size="icon-sm" aria-label={`Download ${x.title} as a PDF`} title="Download as a PDF" onClick={() => void act(() => download(`/api/export/${kind}/${x.id}?format=pdf`), { working: "Making the file", done: (f) => `${f.name} downloaded`, stay: true })}><FileDown size={18} /></Button>
        </li>
      ))}</ul>
      <Tray noun={noun} actions={[
        ...(kind === "resume" ? [{ label: "Copy", icon: <Copy size={16} />, max: 5, run: (l: Picked[]) => act(async () => { for (const x of l) await rpc("resumes.duplicate", { id: x.id }); return l.length; }, { done: (n) => `${plural(n, "copy", "copies")} made` }) }] : []),
        { label: "Delete", icon: <Trash2 size={16} />, tone: "alarm" as const, sensitive: { title: (n: number) => `Delete ${plural(n, noun)}?`, ask: "This can’t be undone. Applications you’ve already approved or sent keep their own copy.", yes: "Delete", hold: "Hold to delete" }, run: (l: Picked[]) => act(() => rpc(kind === "resume" ? "resumes.delete" : "letters.delete", { ids: l.map((x) => x.id) }), { done: (n) => `${plural(n, noun)} deleted` }) },
      ]} />
    </>
  );
}
