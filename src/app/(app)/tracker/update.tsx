"use client";
import { PenLine } from "lucide-react";
import { useId, useState } from "react";
import { SheetButton } from "@/components/dialog";
import { useAct } from "@/components/toast";
import { Button, Textarea } from "@/components/ui";
import { cx, plural } from "@/lib/format";
import { rpc } from "@/lib/rpc";
import { outcomes, type Outcome } from "@/lib/stages";
import type { AppStatus } from "@/server/services/applications";

export interface Tracked { id: string; title: string; company: string; status: AppStatus; sent: boolean }
/** Report what's happened, with or without a note. It changes the person's own record and nothing else. */
export function Update({ items, then, solid }: { items: Tracked[]; then?: () => void; solid?: boolean }) {
  const one = items.length === 1 ? items[0]! : null;
  return (
    <SheetButton label="Update" ariaLabel={one ? `Update ${one.title}, ${one.company}` : undefined} size="sm" tone={solid ? "solid" : "soft"} icon={<PenLine size={15} />} title={one ? "What’s new?" : `What’s new with these ${items.length}?`} lead={one ? `${one.title}, ${one.company}` : "The same news and note goes on each of them."}>
      {(close) => <News items={items} done={() => { close(); then?.(); }} />}
    </SheetButton>
  );
}
function News({ items, done }: { items: Tracked[]; done: () => void }) {
  const { act, busy } = useAct(), id = useId(), options = outcomes(items), [to, setTo] = useState<Outcome["to"] | null>(null), [note, setNote] = useState(""), body = note.trim(), alone = items.length === 1;
  const save = () => act<unknown>(() => (to ? rpc("applications.status", { ids: items.map((i) => i.id), status: to, note: body || undefined }) : rpc("applications.note", { id: items[0]!.id, body })), {
    then: done, done: () => (to === "interview" ? { title: alone ? "Good news. There’s a page to get ready on" : `Good news. ${plural(items.length, "interview")} to get ready for`, action: { label: "Get ready", href: "/interviews" } } : to ? (alone ? "Noted" : `${plural(items.length, "application")} updated`) : "Note kept"),
  });
  return (
    <form className="grid gap-6" onSubmit={(e) => { e.preventDefault(); if (to || (alone && body)) void save(); }}>
      {options.length > 0 && <fieldset className="grid min-w-0 gap-2"><legend className="sr-only">What happened</legend>{options.map((o) => (
        <label key={o.to} className={cx("flex cursor-pointer items-center gap-3 rounded-[14px_14px_14px_4px] border px-4 py-3 transition-colors hover:border-current has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-(--ring)", to === o.to ? "border-current bg-wash" : "border-line")}>
          <input type="radio" name={`${id}-to`} className="accent-(--accent)" checked={to === o.to} onChange={() => setTo(o.to)} />{o.label}
        </label>
      ))}</fieldset>}
      <div className="grid gap-1.5"><label htmlFor={`${id}-note`} className="font-semibold">{options.length ? "Anything to remember" : "Add a note"} <span className="font-normal text-soft">(optional)</span></label><Textarea id={`${id}-note`} rows={3} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Who you spoke to, what they said" /></div>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-3"><Button type="submit" tone="solid" busy={busy} disabled={!to && !(alone && body)}>Save</Button><p className="small max-w-[34ch] text-soft">This is your own record. It doesn’t tell the employer anything.</p></div>
    </form>
  );
}
