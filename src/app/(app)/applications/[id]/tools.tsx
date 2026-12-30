"use client";
import { Check as Tick, FileText, Mail, PenLine, Plus, RotateCcw, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useId, useState } from "react";
import { SheetButton } from "@/components/dialog";
import { Hold } from "@/components/hold";
import { FROM, theirsAlone } from "@/components/pack-view";
import { useAct } from "@/components/toast";
import { Button, buttonClass, Check, Input, Note, Select, Textarea } from "@/components/ui";
import { cx } from "@/lib/format";
import { rpc } from "@/lib/rpc";
import { outcomes } from "@/lib/stages";
import type { Answer, AppStatus } from "@/server/services/applications";
import { leftOut } from "../../resumes/new-resume";
import { prepareJobs } from "../../jobs/job-actions";

export interface DocChoice { id: string; title: string; about: string }
/** Swap in another resume or letter, or open the one that's here to change its words. */
export function DocTools({ appId, kind, current, choices, jobId, claude }: { appId: string; kind: "resume" | "letter"; current: string | null; choices: DocChoice[]; jobId: string; claude: boolean }) {
  const { act, busy } = useAct(), router = useRouter(), name = useId(), noun = kind === "resume" ? "resume" : "letter", [use, setUse] = useState(claude);
  const pick = (id: string | null, close?: () => void) => act(() => rpc("applications.edit", { id: appId, ...(kind === "resume" ? { resumeId: id! } : { letterId: id }) }), { done: id ? `Using that ${noun}` : "This one goes without a letter", then: close });
  const write = (close: () => void) => act(async () => { const r = await rpc("letters.create", { jobId, useClaude: use && claude }); await rpc("applications.edit", { id: appId, letterId: r.id }); return r; }, { working: use && claude ? "Claude is writing it" : "Setting it out", stay: true, done: (r) => ({ title: use && claude ? "Your letter is ready to read" : "Your outline is ready", ...leftOut(r.dropped) }), then: (r) => { close(); router.push(`/letters/${r.id}`); } });
  return (
    <div className="flex flex-wrap items-center gap-1">
      {current && <Link href={`/${kind}s/${current}`} className={buttonClass({ tone: "quiet", size: "sm" })}><PenLine size={16} aria-hidden="true" />Edit</Link>}
      <SheetButton label={current ? "Change" : `Add a ${noun}`} tone={current ? "quiet" : "soft"} size="sm" icon={current ? <FileText size={16} /> : <Plus size={16} />} title={`Which ${noun}?`} lead="Only this application changes. Your other applications keep what they have.">
        {(close) => (
          <div className="grid gap-6">
            {choices.length > 0 && <fieldset className="grid min-w-0 gap-1.5"><legend className="sr-only">Your {noun}s</legend>{choices.map((c) => (
              <label key={c.id} className={cx("flex cursor-pointer items-start gap-3 rounded-[14px_14px_14px_4px] border px-4 py-3 transition-colors hover:border-current", c.id === current ? "border-current bg-wash" : "border-line")}>
                <input type="radio" name={name} className="mt-1.5 accent-(--accent)" checked={c.id === current} disabled={busy} onChange={() => void pick(c.id, close)} /><span><span className="block font-semibold [overflow-wrap:anywhere]">{c.title}</span><span className="small text-soft">{c.about}</span></span>
              </label>
            ))}</fieldset>}
            {kind === "letter" && <div className="grid gap-4 border-t pt-5"><p className="title-sm">Write one for this job</p><Check checked={use && claude} disabled={!claude} onChange={(e) => setUse(e.target.checked)} label="Have Claude write a first draft" hint={claude ? "It uses only what you’ve confirmed and what the advert says. Uses one document credit." : "Claude isn’t connected on this site. You’ll get an outline to write in."} /><div className="flex flex-wrap gap-2"><Button tone="solid" size="sm" busy={busy} onClick={() => void write(close)}>Start the letter</Button>{current && <Button size="sm" tone="quiet" disabled={busy} onClick={() => void pick(null, close)}>Send it without a letter</Button>}</div></div>}
            {kind === "resume" && <p className="text-soft">Need a different one? <Link href="/resumes" className="link">Make a new resume</Link>, then choose it here.</p>}
          </div>
        )}
      </SheetButton>
    </div>
  );
}

/** The employer's questions. Each answer is stored as soon as you leave it. */
export function AnswerForm({ appId, answers }: { appId: string; answers: Answer[] }) {
  const yours = answers.filter((a) => !theirsAlone(a)), alone = answers.filter(theirsAlone);
  return (
    <div className="grid gap-8">
      {yours.length > 0 && <ol className="grid gap-x-14 border-b @4xl:grid-cols-2">{yours.map((a) => <AnswerRow key={a.id} appId={appId} a={a} />)}</ol>}
      {alone.length > 0 && <Note><p className="font-semibold">{alone.length === 1 ? "One question is" : `${alone.length} questions are`} yours alone</p><p className="mt-1 text-soft">These are personal or ask you to agree to something, so you’ll answer on the employer’s own page, where you can read the full wording.</p><ul className="small mt-2.5 list-disc space-y-1 pl-5 text-soft">{alone.map((a) => <li key={a.id} className="[overflow-wrap:anywhere]">{a.label.length > 160 ? `${a.label.slice(0, 160)}…` : a.label}</li>)}</ul></Note>}
    </div>
  );
}
function AnswerRow({ appId, a }: { appId: string; a: Answer }) {
  const { act, busy } = useAct(), id = useId(), [value, setValue] = useState(a.answer ?? ""), [saved, setSaved] = useState(a.answer ?? ""), [told, setTold] = useState(false);
  const save = async (v = value) => { const t = v.trim(); if (t === saved.trim()) return; const r = await act(() => rpc("applications.answer", { applicationId: appId, answerId: a.id, value: t || null }), { done: () => null }); if (r !== undefined) { setSaved(t); setTold(true); } };
  const set = (v: string) => { setValue(v); setTold(false); }, now = (v: string) => { set(v); void save(v); };
  const picks = new Set(value.split("\n").filter(Boolean)), missing = a.required && !value.trim(), long = a.field_type === "textarea" || (a.field_type === "text" && a.label.length > 90);
  const options = a.options.length ? a.options : a.field_type === "boolean" ? [{ label: "Yes", value: "Yes" }, { label: "No", value: "No" }] : [], few = options.length > 0 && options.length <= 4 && a.field_type !== "multiselect", shared = { id, "aria-describedby": `${id}-s`, "aria-required": a.required || undefined };
  return (
    <li className={cx("grid content-start gap-2 border-t py-5", (a.field_type === "multiselect" && options.length > 6) && "@4xl:col-span-2")}>
      {few || a.field_type === "multiselect" ? <p id={`${id}-l`} className="font-semibold [overflow-wrap:anywhere]">{a.label}{!a.required && <span className="font-normal text-soft"> (optional)</span>}</p> : <label htmlFor={id} className="font-semibold [overflow-wrap:anywhere]">{a.label}{!a.required && <span className="font-normal text-soft"> (optional)</span>}</label>}
      {few ? <div role="radiogroup" aria-labelledby={`${id}-l`} className="flex flex-wrap gap-2">{options.map((o) => { const on = value === o.value; return <label key={o.value} className={cx("cursor-pointer rounded-full border px-4 py-1.5 transition-colors has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-(--ring)", on ? "border-accent bg-accent text-on-accent" : "border-line-strong hover:border-current")}><input type="radio" name={id} className="sr-only" checked={on} onChange={() => now(o.value)} />{o.label}</label>; })}{value && !a.required && <Button size="sm" tone="quiet" onClick={() => now("")}>Clear</Button>}</div>
        : a.field_type === "multiselect" ? <div role="group" aria-labelledby={`${id}-l`} className="grid gap-2.5 sm:grid-cols-2">{options.map((o) => <Check key={o.value} label={o.label} checked={picks.has(o.value)} onChange={(e) => { if (e.target.checked) picks.add(o.value); else picks.delete(o.value); now(options.filter((x) => picks.has(x.value)).map((x) => x.value).join("\n")); }} />)}</div>
          : options.length ? <Select {...shared} value={value} onChange={(e) => now(e.target.value)}><option value="">Choose one</option>{options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</Select>
            : long ? <Textarea {...shared} rows={4} maxLength={5000} value={value} onChange={(e) => set(e.target.value)} onBlur={() => void save()} /> : <Input {...shared} maxLength={1000} value={value} onChange={(e) => set(e.target.value)} onBlur={() => void save()} onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }} />}
      <p id={`${id}-s`} role="status" className={cx("small flex min-h-[1.4em] items-center gap-1.5", missing ? "text-alarm" : "text-soft")}>{busy ? "Saving" : told ? <><Tick size={15} aria-hidden="true" />{value ? "Saved" : "Left blank"}</> : missing ? "They need an answer to this one." : value !== saved ? "Not saved yet" : value ? FROM[a.source] : "You can leave this blank."}</p>
    </li>
  );
}
export function PortfolioSwitch({ appId, on, link }: { appId: string; on: boolean; link: boolean }) {
  const { act, busy } = useAct();
  return <Check className="mt-6 border-t pt-5" checked={on} disabled={busy} onChange={(e) => { const next = e.target.checked; void act(() => rpc("applications.edit", { id: appId, includePortfolio: next }), { done: next ? "Your portfolio goes with it" : "Your portfolio stays out of it" }); }} label="Send my portfolio with this one" hint={on && !link ? <>There’s nothing to link to yet. <Link href="/portfolio" className="link">Publish your portfolio</Link>, or add your own site to your profile.</> : "A link to your page goes in the form and on your details."} />;
}

export function WhatHappened({ id, status }: { id: string; status: AppStatus }) {
  const { act, busy } = useAct(), list = outcomes([{ status, sent: true }]);
  if (!list.length) return null;
  return <div className="grid gap-2.5"><p className="title-sm">Heard anything?</p><div className="flex flex-wrap gap-2">{list.map(({ to, label }) => <Button key={to} size="sm" busy={busy} onClick={() => void act(() => rpc("applications.status", { ids: [id], status: to }), { done: () => (to === "interview" ? { title: "We’ve started your interview notes", action: { label: "Prepare for it", href: "/interviews" } } : "Noted") })}>{label}</Button>)}</div></div>;
}
export function AddNote({ id }: { id: string }) {
  const { act, busy } = useAct(), [text, setText] = useState("");
  return (
    <form className="grid gap-2.5" onSubmit={(e) => { e.preventDefault(); if (text.trim()) void act(() => rpc("applications.note", { id, body: text.trim() }), { done: "Note kept", then: () => setText("") }); }}>
      <label htmlFor="note" className="font-semibold">Add a note</label><Textarea id="note" rows={2} maxLength={5000} value={text} onChange={(e) => setText(e.target.value)} placeholder="Who you spoke to, what they said" />
      <div><Button size="sm" busy={busy} disabled={!text.trim()}>Keep it</Button></div>
    </form>
  );
}
export function StartAgain({ jobId, label = "Prepare an application", dead }: { jobId: string; label?: string; dead?: boolean }) {
  const { act, busy } = useAct();
  return <Button tone="solid" busy={busy} disabled={dead} title={dead ? "This vacancy isn’t open" : undefined} icon={label === "Prepare an application" ? <PenLine size={17} /> : <RotateCcw size={17} />} onClick={() => void prepareJobs(act, [jobId])}>{label}</Button>;
}
export function WriteToContact({ emailId, name, jobId, appId, claude }: { emailId: string; name: string; jobId: string; appId: string; claude: boolean }) {
  const { act, busy } = useAct(), router = useRouter();
  return <Button size="sm" busy={busy} icon={<Mail size={16} />} onClick={() => void act(() => rpc("email.draft", { contactEmailId: emailId, jobId, applicationId: appId, useClaude: claude }), { working: claude ? "Writing a draft" : "Starting a draft", done: "Draft ready to read", stay: true, then: (d) => router.push(`/email/${d}`) })}>Write to {name}</Button>;
}
export function DeleteApplication({ id, title }: { id: string; title: string }) {
  const { act } = useAct(), router = useRouter();
  return (
    <SheetButton label="Delete" tone="quiet" size="sm" icon={<Trash2 size={16} />} title="Delete this application?" lead={`Your answers, notes and history for ${title} go for good. Your resumes and letters stay.`}>
      {(close) => <Hold alarm label="Hold to delete" ask="Delete this application and its history? This can’t be undone." yes="Delete it" done="Deleted" onConfirm={() => act(() => rpc("applications.delete", { ids: [id] }), { done: "Application deleted", stay: true, then: () => { close(); router.push("/tracker"); router.refresh(); } })} />}
    </SheetButton>
  );
}
