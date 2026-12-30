"use client";
import { Ban, Bookmark, BookmarkCheck, MailSearch, PenLine, ShieldQuestion, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { cx } from "@/lib/format";
import { relevance, type Family } from "@/lib/roles";
import { rpc } from "@/lib/rpc";
import type { Contact, ContactEmail } from "@/server/services/contacts";
import { SheetButton } from "./dialog";
import { Pick } from "./selection";
import { EMAIL, ORIGIN } from "./status";
import { useAct } from "./toast";
import { EmailText, Button, Check, Field, Note, OutLink, Select } from "./ui";
import { When } from "./when";


export interface JobChoice { id: string; title: string }
export const verify = (act: ReturnType<typeof useAct>["act"], emailId: string) => act(() => rpc("contacts.verify", { emailId }), { working: "Asking the mail server", done: (r) => (r.status === "pending" ? "Still being checked. Look again in a minute" : `Checked: ${EMAIL.map[r.status][0].toLowerCase()}`) });

/** One person: who they are, why they matter for this job, and what we know about reaching them. */
export function Person({ c, family, jobs, claude, finder, pick, company }: { c: Contact; family?: Family; jobs: JobChoice[]; claude: boolean; finder: boolean; pick?: boolean; company?: ReactNode }) {
  const { act, busy } = useAct(), why = family ? relevance(c.title, family) : null, quote = c.sources.find((s) => s.quote), from = c.sources.find((s) => s.url), best = c.emails.find((e) => e.status !== "invalid");
  return (
    <li className={cx("grid gap-x-4 gap-y-3 py-6", pick && "grid-cols-[auto_minmax(0,1fr)]")}>
      {pick && <Pick item={{ id: c.id, title: c.full_name, sub: c.company_name }} className="mt-0.5 self-start" />}
      <div className="grid min-w-0 gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)] lg:gap-10">
        <div className="grid content-start gap-1.5">
          <h3 className="title">{c.full_name}</h3>
          <p>{c.title ?? "Role not known"}{company}</p>
          {why && <p className="text-soft">{why.reason}</p>}
          {quote?.quote && <p className="small text-soft">Their site says: “{quote.quote.slice(0, 180)}{quote.quote.length > 180 && "…"}”</p>}
          <p className="small text-soft">{from?.url ? <OutLink href={from.url}>Where we found them</OutLink> : c.sources[0]?.kind === "you" ? "Added by you" : "From a contact provider"}, <When at={c.last_checked_at} />{c.profile_url && <>. <OutLink href={c.profile_url}>Public profile</OutLink></>}</p>
        </div>
        <div className="grid content-start gap-3">
          {c.blocked ? <Note>You’ve said not to contact this person, or they’ve asked not to be. We won’t let an email go out.</Note> : c.emails.length ? <ul className="grid gap-2.5">{c.emails.map((e) => <Address key={e.id} e={e} finder={finder} />)}</ul> : <p className="text-soft">We don’t have a work address for them.</p>}
          <div className="-ml-3.5 flex flex-wrap items-center">
            {!c.blocked && best && <WriteTo emailId={best.id} name={c.full_name} jobs={jobs} claude={claude} />}
            {!c.blocked && !c.emails.length && <Button size="sm" tone="quiet" busy={busy} disabled={!c.company_domain} title={!c.company_domain ? "We need the company’s website first" : finder ? undefined : "No email finder is connected, so we can only work from addresses we already have"} icon={<MailSearch size={16} />} onClick={() => void act(() => rpc("contacts.findEmail", { id: c.id }), { working: "Looking for a work address", done: (r) => ({ state: r.found ? "done" : "partial", title: r.found ? "Found one" : "No address found", detail: r.notes.join(" ") || undefined }) })}>Find an address</Button>}
            <Button size="sm" tone="quiet" disabled={busy} aria-pressed={c.saved} icon={c.saved ? <BookmarkCheck size={16} /> : <Bookmark size={16} />} onClick={() => void act(() => rpc("contacts.save", { ids: [c.id], saved: !c.saved }), { done: c.saved ? "Taken off your list" : "Saved" })}>{c.saved ? "Saved" : "Save"}</Button>
            {!c.blocked && c.emails.length > 0 && <Button size="sm" tone="quiet" disabled={busy} icon={<Ban size={16} />} onClick={() => void act(() => rpc("contacts.block", { id: c.id }), { done: `We won’t email ${c.full_name}` })}>Don’t contact</Button>}
            <Button size="sm" tone="quiet" disabled={busy} icon={<Trash2 size={16} />} aria-label={`Delete ${c.full_name}`} onClick={() => void act(() => rpc("contacts.delete", { ids: [c.id] }), { done: "Deleted" })}>Delete</Button>
          </div>
        </div>
      </div>
    </li>
  );
}
export function Address({ e, finder }: { e: ContactEmail; finder: boolean }) {
  const { act, busy } = useAct(), settled = e.status === "valid" || e.status === "invalid";
  return (
    <li className="grid gap-1.5 rounded-[14px_14px_14px_4px] bg-wash px-4 py-3">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5"><span className={cx("font-semibold [overflow-wrap:anywhere]", e.status === "invalid" && "line-through decoration-1")}><EmailText>{e.email}</EmailText></span><EMAIL.Chip of={e.status} /></div>
      <div className="small flex flex-wrap items-center gap-x-3 gap-y-1.5 text-soft"><ORIGIN.Chip of={e.origin} />{e.confidence !== null && <span className="tnum">{e.confidence}% sure</span>}<span>{e.last_checked_at ? <>checked <When at={e.last_checked_at} /></> : "never checked"}</span>{e.source_url && <OutLink href={e.source_url}>Source</OutLink>}</div>
      {!settled && <div><Button size="sm" tone="quiet" className="-ml-3.5" busy={busy} disabled={!finder} title={finder ? undefined : "This needs an email checker, and none is connected on this site"} icon={<ShieldQuestion size={16} />} onClick={() => void verify(act, e.id)}>Check it works</Button></div>}
    </li>
  );
}
export function WriteTo({ emailId, name, jobs, claude, solid }: { emailId: string; name: string; jobs: JobChoice[]; claude: boolean; solid?: boolean }) {
  const router = useRouter(), { act, busy } = useAct(), [job, setJob] = useState(jobs[0]?.id ?? ""), [use, setUse] = useState(claude);
  return (
    <SheetButton label="Write to them" icon={<PenLine size={16} />} tone={solid ? "solid" : "quiet"} size="sm" title={`Write to ${name}`} lead="You’ll get a draft to read and change. Nothing is sent from here.">
      {(close) => (
        <div className="grid gap-5">
          <Field id="about" label="What’s it about?"><Select id="about" value={job} onChange={(e) => setJob(e.target.value)}>{jobs.map((j) => <option key={j.id} value={j.id}>{j.title}</option>)}<option value="">No particular job</option></Select></Field>
          <Check checked={use && claude} disabled={!claude} onChange={(e) => setUse(e.target.checked)} label="Have Claude write a first draft" hint={claude ? "It uses only what you’ve confirmed, and what we know about them and the job. Uses one document credit." : "Claude isn’t connected on this site, so you’ll start from a short outline."} />
          <div><Button tone="solid" busy={busy} onClick={() => void act(() => rpc("email.draft", { contactEmailId: emailId, jobId: job || null, useClaude: use && claude }), { working: use && claude ? "Writing a draft" : "Starting a draft", done: "Draft ready to read", stay: true, then: (r) => { close(); router.push(`/email/${r}`); } })}>Start the draft</Button></div>
        </div>
      )}
    </SheetButton>
  );
}
