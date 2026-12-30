"use client";
import { CalendarClock, ListChecks } from "lucide-react";
import { useId, useState } from "react";
import { SheetButton } from "@/components/dialog";
import { useUnsaved } from "@/components/poll";
import { useAct } from "@/components/toast";
import { Button, Check, Field, Input, Select, Textarea } from "@/components/ui";
import { rpc } from "@/lib/rpc";
import type { Interview } from "@/server/services/interviews";

const rest = (i: Interview) => ({ id: i.id, scheduledAt: i.scheduled_at && new Date(i.scheduled_at).toISOString(), durationMinutes: i.duration_minutes, location: i.location, notes: i.notes, status: i.status });
/** An instant as the reader's own clock shows it, the way a date field wants it. */
const local = (iso: string | null) => { if (!iso) return ""; const d = new Date(iso); return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16); };

export function Schedule({ i }: { i: Interview }) {
  return <SheetButton label={i.scheduled_at ? "Change" : "Add the date"} size="sm" tone={i.scheduled_at ? "soft" : "solid"} icon={<CalendarClock size={16} />} title="When and where" lead="In your own time zone.">{(close) => <Form i={i} close={close} />}</SheetButton>;
}
function Form({ i, close }: { i: Interview; close: () => void }) {
  const { act, busy } = useAct(), id = useId(), [at, setAt] = useState(local(i.scheduled_at)), [mins, setMins] = useState(i.duration_minutes), [where, setWhere] = useState(i.location ?? ""), [status, setStatus] = useState(i.status), lengths = [...new Set([15, 30, 45, 60, 90, 120, 180, i.duration_minutes])].sort((a, b) => a - b);
  return (
    <form className="grid gap-5" onSubmit={(e) => { e.preventDefault(); void act(() => rpc("interviews.save", { ...rest(i), scheduledAt: at ? new Date(at).toISOString() : null, durationMinutes: mins, location: where.trim() || null, status: !at && status === "scheduled" ? "preparing" : status }), { done: "Interview saved", then: close }); }}>
      <div className="grid gap-5 sm:grid-cols-2"><Field id={`${id}-at`} label="Date and time"><Input id={`${id}-at`} type="datetime-local" value={at} onChange={(e) => setAt(e.target.value)} /></Field>
        <Field id={`${id}-len`} label="How long"><Select id={`${id}-len`} value={mins} onChange={(e) => setMins(Number(e.target.value))}>{lengths.map((m) => <option key={m} value={m}>{m} minutes</option>)}</Select></Field></div>
      <Field id={`${id}-where`} label="Where"><Input id={`${id}-where`} maxLength={300} value={where} onChange={(e) => setWhere(e.target.value)} placeholder="A meeting link, phone number or address" /></Field>
      <Field id={`${id}-st`} label="Is it still on?"><Select id={`${id}-st`} value={status === "preparing" ? "scheduled" : status} onChange={(e) => setStatus(e.target.value as Interview["status"])}><option value="scheduled">Yes</option><option value="completed">It’s happened</option><option value="cancelled">It was cancelled</option></Select></Field>
      <div><Button type="submit" tone="solid" busy={busy}>Save</Button></div>
    </form>
  );
}
export function Notes({ i }: { i: Interview }) {
  const { act, busy } = useAct(), id = useId(), [text, setText] = useState(i.notes ?? ""), dirty = text.trim() !== (i.notes ?? "");
  useUnsaved(dirty);
  return <div className="grid gap-2"><label htmlFor={id} className="title-sm">Your notes</label><Textarea id={id} rows={4} maxLength={5000} value={text} onChange={(e) => setText(e.target.value)} placeholder="Who you’ll meet, what to bring up" />{dirty && <div><Button size="sm" busy={busy} onClick={() => void act(() => rpc("interviews.save", { ...rest(i), notes: text.trim() || null }), { done: "Notes saved" })}>Save notes</Button></div>}</div>;
}
export function Prepare({ id, claude, again }: { id: string; claude: boolean; again?: boolean }) {
  return again ? <SheetButton label="Make new ones" size="sm" tone="quiet" icon={<ListChecks size={16} />} title="Make new questions?" lead="They replace the ones here. Your practice answers stay.">{(close) => <Make id={id} claude={claude} then={close} />}</SheetButton> : <Make id={id} claude={claude} />;
}
function Make({ id, claude, then }: { id: string; claude: boolean; then?: () => void }) {
  const { act, busy } = useAct(), [use, setUse] = useState(claude);
  return <div className="grid gap-5"><Check checked={use && claude} disabled={!claude} onChange={(e) => setUse(e.target.checked)} label="Have Claude write them for this advert" hint={claude ? "Uses one document credit. Without it, you get questions from our own bank." : "Claude isn’t connected on this site. You’ll get questions from our own bank."} /><div><Button tone="solid" busy={busy} icon={<ListChecks size={17} />} onClick={() => void act(() => rpc("interviews.prepare", { id, useClaude: use && claude }), { working: "Putting questions together", done: (p) => `${p.questions.length} questions ready`, then })}>Prepare questions</Button></div></div>;
}
