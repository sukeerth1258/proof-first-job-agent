"use client";
import { CalendarClock, PenLine } from "lucide-react";
import { useRouter } from "next/navigation";
import { useId, useState } from "react";
import { Popup } from "@/components/dialog";
import { useAct } from "@/components/toast";
import { Button, ButtonLink, Input } from "@/components/ui";
import { formatDate } from "@/lib/format";
import { rpc } from "@/lib/rpc";
import type { FollowUp } from "@/server/services/email";

const inDays = (n: number) => { const d = new Date(); d.setDate(d.getDate() + n); d.setHours(9, 0, 0, 0); return d; }, day = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
export function FollowActions({ f }: { f: FollowUp }) {
  const { act, busy } = useAct(), router = useRouter(), id = useId(), [on, setOn] = useState(""), who = f.to_name ?? f.to_email;
  const move = (d: Date, close: () => void) => act(() => rpc("followups.move", { id: f.id, dueAt: d.toISOString() }), { done: `We’ll remind you on ${formatDate(d.toISOString(), "date")}`, then: close });
  if (f.status === "cancelled") return <Button size="sm" tone="quiet" busy={busy} onClick={() => void move(inDays(7), () => {})}>Remind me after all</Button>;
  return (
    <div className="flex flex-wrap items-center gap-2 max-sm:gap-x-1 max-sm:[&>:first-child]:w-full max-sm:[&>:first-child]:justify-center">
      {f.draft_id ? <ButtonLink href={`/email/${f.draft_id}`} size="sm" tone="solid" icon={<PenLine size={16} />}>Read the draft</ButtonLink>
        : <Button size="sm" tone={f.status === "due" ? "solid" : "soft"} busy={busy} icon={<PenLine size={16} />} onClick={() => void act(() => rpc("followups.draft", { id: f.id }), { working: "Starting a draft", done: "Draft ready to read", stay: true, then: (d) => router.push(`/email/${d}`) })}>Write the follow-up</Button>}
      {!f.draft_id && <Popup label={`Later: move the follow-up with ${who}`} trigger={<><CalendarClock size={16} aria-hidden="true" />Later</>} buttonClassName="inline-flex min-h-9 items-center gap-2 rounded-full px-3.5 text-[0.92rem] font-semibold hover:bg-wash" className="!w-64 !p-4">
        {(close) => <div className="grid gap-1">{([[3, "In three days"], [7, "In a week"], [14, "In two weeks"]] as const).map(([n, t]) => <button key={n} type="button" disabled={busy} onClick={() => void move(inDays(n), close)} className="rounded-xl px-3 py-2 text-left hover:bg-wash">{t}</button>)}
          <form className="mt-2 grid gap-2 border-t px-3 pt-3" onSubmit={(e) => { e.preventDefault(); if (on) void move(new Date(`${on}T09:00:00`), close); }}><label htmlFor={id} className="small font-semibold">On a day you pick</label><Input id={id} type="date" min={day(inDays(1))} value={on} onChange={(e) => setOn(e.target.value)} /><Button size="sm" disabled={!on || busy}>Set it</Button></form></div>}
      </Popup>}
      <Button size="sm" tone="quiet" busy={busy} onClick={() => void act(() => rpc("followups.move", { id: f.id, cancel: true }), { done: `We won’t remind you about ${who}` })}>Let it go</Button>
    </div>
  );
}
