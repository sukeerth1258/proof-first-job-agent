"use client";
import { CircleAlert, Paperclip, Save, Trash2, Undo2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ActionBar } from "@/components/action-bar";
import { SheetButton } from "@/components/dialog";
import { EmailFacts } from "@/components/email-view";
import { ConnectGmail } from "@/components/gmail";
import { Hold } from "@/components/hold";
import { Write } from "@/components/paper";
import { paperFont } from "@/components/paper-font";
import { useSecondsLeft, useUnsaved } from "@/components/poll";
import { useAct } from "@/components/toast";
import { Button, Field, Heading, Pane, Select } from "@/components/ui";
import { counted, plural } from "@/lib/format";
import { rpc } from "@/lib/rpc";
import type { EmailReview } from "@/server/services/email";

interface Doc { id: string; title: string }
/** Writes straight onto the message. Sending unlocks only once what's saved is what's on the page. */
export function EmailEditor({ r, footer, resumes, letters }: { r: EmailReview; footer: string; resumes: Doc[]; letters: Doc[] }) {
  const router = useRouter(), { act, busy, refreshing } = useAct(), d = r.draft, who = d.to_name ?? d.to_email;
  const [now, setNow] = useState({ subject: d.subject, body: d.body, attachResumeId: d.attach_resume_id, attachLetterId: d.attach_cover_letter_id }), [saved, setSaved] = useState(now), dirty = now !== saved && JSON.stringify(now) !== JSON.stringify(saved);
  useUnsaved(dirty);
  const set = (v: Partial<typeof now>) => setNow((o) => ({ ...o, ...v })), words = now.body.split(/\s+/).filter(Boolean).length;
  const save = () => act(() => rpc("email.save", { id: d.id, ...now }), { done: "Draft saved", then: () => setSaved(now) });
  const [round, setRound] = useState(0); // An undo starts the seal over.
  const send = () => act(() => rpc("email.send", { id: d.id, hash: r.hash }), { done: (x) => ({ title: `Sending to ${who}`, detail: "It leaves when the time runs out.", action: { label: "Undo", run: () => void act(() => rpc("email.undo", { id: d.id }), { done: "Stopped. It wasn’t sent" }).then((r) => { if (r !== undefined) setRound((n) => n + 1); }) }, until: x.undoUntil }) });
  const pick = (id: string, label: string, list: Doc[], value: string | null, k: "attachResumeId" | "attachLetterId") => <Field id={id} label={label}><Select id={id} value={value ?? ""} onChange={(e) => set({ [k]: e.target.value || null })}><option value="">Nothing</option>{list.map((x) => <option key={x.id} value={x.id}>{x.title}</option>)}</Select></Field>;
  return (
    <div className="grid items-start gap-x-12 gap-y-9 lg:grid-cols-[minmax(0,1fr)_minmax(18rem,23rem)]">
      <div className="min-w-0">
        <article aria-label="The email" className={`${paperFont.className} bg-[#fffdfa] text-[#211a1c] [color-scheme:light] shadow-[0_2px_4px_-2px_var(--shade),0_40px_80px_-46px_var(--shade)]`}>
          <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1.5 border-b border-[#4a102526] px-[clamp(1.1rem,5vw,2.75rem)] py-5">
            <dt className="text-[#6d5a5f]">From</dt><dd className="[overflow-wrap:anywhere]">{r.preview.from ?? "Your Gmail, once it’s connected"}</dd><dt className="text-[#6d5a5f]">To</dt><dd className="[overflow-wrap:anywhere]">{r.preview.to}</dd>
            <dt className="text-[#6d5a5f]">Subject</dt><dd className="font-semibold"><Write at="subject" label="Subject" placeholder="What it’s about, in a few words" value={now.subject} max={300} onChange={(subject) => set({ subject })} /></dd>
          </dl>
          <div className="px-[clamp(1.1rem,5vw,2.75rem)] py-7 text-[1.04rem] leading-[1.6]"><div className="max-w-[76ch]"><Write free at="body" label="Message" placeholder="Write to them here." value={now.body} max={20_000} onChange={(body) => set({ body })} />
            <p className="mt-6 border-t border-[#4a102526] pt-4 text-[0.94rem] whitespace-pre-wrap text-[#6d5a5f] [overflow-wrap:anywhere]">{footer}</p></div></div>
        </article>
        <p className="small mt-3 text-soft">{plural(words, "word")}.{words > 180 && " Shorter emails get answered more often."} The last line goes on every email, so people can tell you to stop.</p>
      </div>
      <aside className="grid gap-6"><Pane level="glass-strong" aria-live="polite"><Heading>Before it goes</Heading><EmailFacts r={r} /></Pane>
        <Pane><Heading aside={<Paperclip size={18} className="text-soft" aria-hidden="true" />}>Send along</Heading><div className="grid gap-4">{pick("a-r", "Resume", resumes, now.attachResumeId, "attachResumeId")}{pick("a-l", "Cover letter", letters, now.attachLetterId, "attachLetterId")}<p className="small text-soft">They go as PDFs, in the version you see today.</p></div></Pane></aside>
      <ActionBar status={dirty ? "Save your changes, then you can send it." : r.blockers.length ? <span className="inline-flex items-start gap-2 text-ink"><CircleAlert size={18} className="mt-0.5 shrink-0 text-alarm" aria-hidden="true" />{r.blockers.length > 1 ? `${counted(r.blockers.length, "thing")} to sort out before it can go.` : r.blockers[0]}</span> : `It goes to ${who} from your own Gmail. You get a few seconds to undo it.`}>
        <SheetButton label={<span className="sr-only">Delete</span>} ariaLabel="Delete this draft" size="sm" tone="quiet" icon={<Trash2 size={16} />} title="Delete this draft?" lead="It can’t be brought back.">{() => <Hold alarm label="Hold to delete" ask="Delete this draft?" yes="Delete it" done="Deleted" onConfirm={() => act(() => rpc("email.delete", { ids: [d.id] }), { done: "Draft deleted", stay: true, then: () => { setSaved(now); router.push("/email"); router.refresh(); } })} />}</SheetButton>
        {dirty ? <Button tone="solid" busy={busy} icon={<Save size={17} />} onClick={() => void save()}>Save draft</Button> : r.gmail === "connect" ? <ConnectGmail back={`/email/${d.id}`} size="md" /> : <Hold key={round} label="Hold to send" ask={`Send this email to ${who}, exactly as shown?`} yes="Send it" done="On its way" disabled={r.blockers.length > 0 || busy || refreshing} onConfirm={send} />}
      </ActionBar>
    </div>
  );
}
/** The few seconds between approving an email and it leaving. */
export function Leaving({ id, until }: { id: string; until: string }) {
  const { act, busy } = useAct(), left = useSecondsLeft(until);
  return <Button tone="solid" icon={<Undo2 size={17} />} busy={busy} disabled={left === 0} onClick={() => void act(() => rpc("email.undo", { id }), { done: "Stopped. It wasn’t sent" })}>{left ? <>Undo <span className="tnum">({plural(left, "second")} left)</span></> : "Undo"}</Button>;
}
export function Settle({ id }: { id: string }) {
  const { act, busy } = useAct(), say = (wasSent: boolean) => void act(() => rpc("email.settle", { id, wasSent }), { done: wasSent ? "Recorded as sent" : "It’s a draft again. Your credit is back" });
  return <div className="flex flex-wrap gap-2.5"><Button tone="solid" busy={busy} onClick={() => say(true)}>It’s in my Sent folder</Button><Button busy={busy} onClick={() => say(false)}>It isn’t there</Button></div>;
}
