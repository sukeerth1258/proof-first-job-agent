"use client";
import { Check, Copy, ExternalLink, FileDown, Hand, Puzzle, Send, X } from "lucide-react";
import Link from "next/link";
import { useState, type ReactNode } from "react";
import { cx, plural } from "@/lib/format";
import { download, rpc } from "@/lib/rpc";
import type { Submission } from "@/server/services/applications";
import { SheetButton } from "./dialog";
import { Hold } from "./hold";
import { Poll, useSecondsLeft } from "./poll";
import { Working } from "./seal";
import { useAct } from "./toast";
import { Button, Field, Note, OutLink, Textarea } from "./ui";
import { When } from "./when";

export interface Kit { resumeId: string | null; letterId: string | null; details: [string, string][]; answers: { label: string; value: string | null; alone: boolean }[]; formKnown: boolean }
type Method = Submission["method"];
const LIVE = ["prepared", "form_opened", "form_filled", "submit_pressed", "manual_action_required"];

/** Sends an approved application. It says "sent" only once the employer's site or the person says so. */
export function SendPanel({ id, company, methods, paired, last, kit, until }: { id: string; company: string; methods: { employerApi: boolean; extension: boolean }; paired: boolean; last: Submission | null; kit: Kit; /** When the time to undo the approval runs out. */ until: string | null }) {
  const left = useSecondsLeft(until), /* Off until the countdown is known, not only while it runs. */ wait = !!until && left !== 0, live = last && LIVE.includes(last.status) ? last : null;
  if (live) return <Under {...{ id, company, s: live, kit }} />;
  return (
    <div className="grid gap-5">
      {!!left && <p className="text-soft">You can still undo your approval. These open in <span className="tnum">{plural(left, "second")}</span>.</p>}
      {last?.status === "failed" && <Note tone="alarm">The last try didn’t go through{last.error ? `: ${last.error.replace(/\.$/, "")}` : ""}. Nothing was recorded as sent.</Note>}
      <ul className="grid gap-4">
        {methods.employerApi && <Way icon={<Send size={20} />} title={`Send it straight to ${company}`} says="They’ve given us direct access, so their system confirms it itself. We try once and never again without asking."><Start id={id} method="employer_api" company={company} wait={wait} /></Way>}
        {methods.extension && <Way icon={<Puzzle size={20} />} title="Have the browser helper fill in their form" says="You check it on their page and press their submit button yourself. The helper then looks for their confirmation.">{paired ? <Start id={id} method="extension" company={company} wait={wait} /> : <p>The helper isn’t connected yet. <Link href="/settings#extension" className="link">Set it up</Link> in a minute or two.</p>}</Way>}
        <Way icon={<Hand size={20} />} title="Fill in their form yourself" says={methods.extension || methods.employerApi ? "Everything you need, ready to copy, next to a link to their official page." : `${company}’s site doesn’t take applications from outside tools, so this is the way in. We’ll put everything you need beside a link to their official page.`}><Start id={id} method="manual" company={company} wait={wait} /></Way>
      </ul>
    </div>
  );
}
const Way = ({ icon, title, says, children }: { icon: ReactNode; title: string; says: string; children: ReactNode }) => (
  <li className="glass fold grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-3 p-5 sm:p-6"><span className="mt-1 text-soft" aria-hidden="true">{icon}</span><div className="grid gap-3"><div><h3 className="title-sm">{title}</h3><p className="mt-1 max-w-prose text-soft">{says}</p></div>{children}</div></li>
);
function Start({ id, method, company, wait }: { id: string; method: Method; company: string; wait: boolean }) {
  const { act, busy } = useAct(), go = () => act(() => rpc("applications.submit", { id, method }), { working: "Checking the vacancy is still open", done: method === "employer_api" ? "On its way. Waiting for their answer" : method === "extension" ? "Ready. Open their form" : "Ready. Everything’s laid out below" });
  return method === "employer_api" ? <Hold label="Hold to send" ask={`Send this application to ${company} now? It can’t be taken back.`} yes="Send it" done="Handed over" disabled={busy || wait} onConfirm={go} />
    : <div><Button tone={method === "extension" ? "solid" : "soft"} busy={busy} disabled={wait} onClick={() => void go()}>{method === "extension" ? "Get it ready" : "Show me what I need"}</Button></div>;
}
/** An attempt that has started and hasn't ended. */
function Under({ id, company, s, kit }: { id: string; company: string; s: Submission; kit: Kit }) {
  const { act, busy } = useAct(), hand = s.method === "manual", pressed = s.status === "submit_pressed";
  const says: Partial<Record<Submission["status"], [string, string]>> = {
    prepared: s.method === "extension" ? ["Open their form", "The helper will offer to fill it in when the page loads. Read it through, then press their submit button."] : [`Waiting for ${company}`, "We’ve handed it to their system and are waiting for its answer."],
    form_opened: ["Their form is open", "Use the helper’s panel on their page to fill it in."], form_filled: ["Filled in, and waiting for you", "Read it through on their page, then press their submit button."],
    submit_pressed: ["You pressed submit", `We haven’t seen ${company}’s confirmation yet. If their page said it went through, tell us. If you aren’t sure, look for an email from them before you try again.`], manual_action_required: ["Fill in their form", "Copy what you need from here. We’ve kept the order their form uses, as far as we know it."],
  };
  const [title, lead] = says[s.status]!;
  return (
    <div className="glass fold grid gap-6 p-5 sm:p-8">
      {!hand && <Poll every={3000} />}
      <div className="flex items-start gap-3">{!hand && !pressed && <Working size={24} className="mt-1" />}<div><h3 className="title">{title}</h3><p className="mt-1 max-w-prose text-soft">{lead}</p></div></div>
      {!(s.method === "employer_api") && !pressed && <div className="flex flex-wrap items-center gap-3"><OutLink href={s.application_url} button={{ tone: "solid", icon: <ExternalLink size={17} /> }}>Open {company}’s form</OutLink>{!hand && <Button tone="quiet" busy={busy} onClick={() => void act(() => rpc("applications.submit", { id, method: "manual" }), { working: "Laying everything out", done: "Everything you need is below" })}>Do it by hand instead</Button>}</div>}
      {hand && <KitView kit={kit} />}
      {(hand || pressed) && <Settle s={s} company={company} />}
      {hand && <p className="small text-soft">Started <When at={s.created_at} />.</p>}
    </div>
  );
}
export function Settle({ s, company }: { s: Pick<Submission, "id">; company: string }) {
  const { act, busy } = useAct(), [said, setSaid] = useState("");
  return (
    <div className="grid gap-3 border-t pt-5"><p className="title-sm">Did it go through?</p>
      <div className="flex flex-wrap gap-2.5">
        <SheetButton label="Yes, I applied" tone="solid" icon={<Check size={17} />} title={`Record your application to ${company}`} lead="We’ll note that you told us, not that we saw it ourselves.">
          {(close) => <div className="grid gap-5"><Field id="said" label="What did their page or email say?" hint="A reference number helps if you ever need to chase it. You can leave this blank."><Textarea id="said" rows={3} maxLength={1000} value={said} onChange={(e) => setSaid(e.target.value)} /></Field><div><Button tone="solid" busy={busy} onClick={() => void act(() => rpc("applications.outcome", { submissionId: s.id, applied: true, detail: said.trim() || undefined }), { done: "Recorded as submitted", then: close })}>Record it</Button></div></div>}
        </SheetButton>
        <Button busy={busy} icon={<X size={17} />} onClick={() => void act(() => rpc("applications.outcome", { submissionId: s.id, applied: false }), { done: "Noted. It isn’t marked as sent" })}>No, it didn’t</Button>
      </div></div>
  );
}
function KitView({ kit }: { kit: Kit }) {
  const { act, busy } = useAct(), get = (path: string) => void act(() => download(path), { working: "Making the file", done: (f) => `${f.name} downloaded`, stay: true });
  return (
    <div className="grid gap-7">
      <div className="flex flex-wrap gap-2.5">{kit.resumeId && (["pdf", "docx"] as const).map((f) => <Button key={f} size="sm" disabled={busy} icon={<FileDown size={16} />} onClick={() => get(`/api/export/resume/${kit.resumeId}?format=${f}`)}>Resume, {f === "pdf" ? "PDF" : "Word"}</Button>)}{kit.letterId && (["pdf", "docx"] as const).map((f) => <Button key={f} size="sm" disabled={busy} icon={<FileDown size={16} />} onClick={() => get(`/api/export/letter/${kit.letterId}?format=${f}`)}>Letter, {f === "pdf" ? "PDF" : "Word"}</Button>)}</div>
      <ul className="divide-y border-y">{kit.details.map(([k, v]) => <Line key={k} label={k} value={v} />)}{kit.answers.map((a, i) => <Line key={i} label={a.label} value={a.value} empty={a.alone ? "This one’s yours to answer on their page." : "You left this blank."} />)}</ul>
      {!kit.formKnown && <p className="text-soft">This employer doesn’t publish its questions, so there may be more on the form than you see here.</p>}
    </div>
  );
}
function Line({ label, value, empty }: { label: string; value: string | null; empty?: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <li className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-4 py-3"><div><p className="small text-soft">{label}</p><p className={cx("whitespace-pre-wrap [overflow-wrap:anywhere]", !value && "text-soft")}>{value ?? empty}</p></div>
      {value && <Button size="sm" tone="quiet" icon={copied ? <Check size={16} /> : <Copy size={16} />} aria-label={`Copy ${label}`} onClick={() => void navigator.clipboard.writeText(value).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1800); })}>{copied ? "Copied" : "Copy"}</Button>}</li>
  );
}
