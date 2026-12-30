import Link from "next/link";
import { Decide, ReviewAgain, Undo } from "@/components/decide";
import { History } from "@/components/history";
import { kitOf, PackView } from "@/components/pack-view";
import { Person } from "@/components/who";
import { Poll } from "@/components/poll";
import { Working } from "@/components/seal";
import { SendPanel } from "@/components/send-panel";
import { APP, JOB } from "@/components/status";
import { ButtonLink, Facts, Heading, OutLink, Pane } from "@/components/ui";
import { When } from "@/components/when";
import type { JobStatus } from "@/lib/verification";
import { plural } from "@/lib/format";
import { familyOf, relevance } from "@/lib/roles";
import { requireViewer } from "@/server/auth";
import { isConfigured } from "@/server/env";
import { load, maybe } from "@/server/page";
import { getPack } from "@/server/services/applications";
import { getContact, listContacts } from "@/server/services/contacts";
import { listLetters, listResumes } from "@/server/services/studio";
import { extensionStatus } from "@/server/services/submission";
import { AddNote, AnswerForm, DeleteApplication, DocTools, PortfolioSwitch, StartAgain, WhatHappened, WriteToContact } from "./tools";

export const metadata = { title: "Application" };
const DEAD = ["closed", "expired", "suspicious"], HOW = { employer_api: "Sent straight to the employer’s system", extension: "Sent from their page, with the browser helper", manual: "You filled in their form" }, SAW = { employer_api: "The employer’s system", page_detected: "Their page showed it", user_reported: "You told us" };

export default async function ApplicationPage({ params }: PageProps<"/applications/[id]">) {
  const v = await requireViewer(), { id } = await params, p = await load(id, () => getPack(v.userId, id)), a = p.app, claude = isConfigured("anthropic");
  const [resumes, letters, ext, who, people] = await Promise.all([listResumes(v.userId), listLetters(v.userId), extensionStatus(v.userId), a.contact_id ? maybe(() => getContact(v.userId, a.contact_id!)) : null, a.company_id ? listContacts(v.userId, { companyId: a.company_id }) : []]);
  const review = a.status === "ready_for_review" || (a.status === "application_failed" && !p.approval?.current), changed = a.status === "approved" && !!p.approval && !p.approval.current, sending = !review && !changed && ["approved", "confirmation_pending", "application_failed"].includes(a.status), started = !["saved", "preparing"].includes(a.status) && !!p.resume, sent = p.submissions.find((s) => s.status === "confirmed"), dead = DEAD.includes(a.verification_status);
  const contact = who ?? people.find((c) => !c.blocked) ?? null, address = contact?.emails.find((e) => e.status !== "invalid"), why = contact?.title ? relevance(contact.title, familyOf(a.title))?.reason ?? null : null;
  return (
    <>
      <div className="mb-14 grid items-start gap-x-14 gap-y-10 lg:grid-cols-12">
        <header className="grid gap-4 lg:col-span-7"><div className="flex flex-wrap items-center gap-2"><APP.Chip of={a.status} />{dead && <JOB.Chip of={a.verification_status as JobStatus} />}</div><h1 className="display-1 [overflow-wrap:anywhere]">{a.title}</h1>
          <p className="text-[1.1rem]">{a.company_id ? <Link href={`/companies/${a.company_id}`} className="link">{a.company_name}</Link> : a.company_name}{a.location && <span className="text-soft">, {a.location}</span>}</p>
          <p className="flex flex-wrap gap-x-5 gap-y-1"><Link href={`/jobs/${a.job_id}`} className="link">The advert and how you match</Link><OutLink href={a.apply_url}>Their own page</OutLink></p></header>
        <div id="send" className="min-w-0 lg:col-span-5 lg:mt-14">
          {a.status === "saved" || a.status === "withdrawn" ? <Pane level="glass-strong" className="grid gap-4"><Heading className="!mb-0">{a.status === "withdrawn" ? "You left this one" : a.prepare_error ? "We stopped partway" : "Not started yet"}</Heading><p className="text-soft">{a.prepare_error ?? (a.status === "withdrawn" ? "Everything you’d written is still here. Prepare it again if you’ve changed your mind." : "We’ll put together a resume, a letter and answers to their questions, for you to read and change.")}</p><div><StartAgain jobId={a.job_id} dead={dead} label={a.prepare_error || a.status === "withdrawn" ? "Prepare it again" : undefined} /></div></Pane>
            : a.status === "preparing" ? <Pane level="glass-strong" className="flex items-start gap-4"><Poll /><Working size={34} /><div><p className="title">Putting it together</p><p className="mt-1.5 text-soft">First we check the vacancy is still open. Then comes the resume, {claude ? "the letter" : "with room for a letter"}, and answers to the questions we can fill in from your vault. You can leave this page, and we’ll tell you when it’s ready.</p></div></Pane>
              : review ? <Pane level="glass-strong" className="grid gap-3"><Heading className="!mb-0">{p.blockers.length ? "Nearly ready" : "Ready for your decision"}</Heading>{p.blockers.length ? <ul className="list-disc space-y-1 pl-5">{p.blockers.map((b) => <li key={b}>{b}</li>)}</ul> : <p className="text-soft">Read it through below. When it’s right, hold the seal to approve it.</p>}{a.prepare_error && <p className="small border-t pt-3 text-soft">{a.prepare_error}</p>}</Pane>
                : changed ? <Pane level="glass-strong" className="grid gap-4"><Heading className="!mb-0">This changed after you approved it</Heading><p className="text-soft">Something in it is different now, such as your resume or your profile. Look it over once more, so that what’s sent is what you’ve seen.</p><div><ReviewAgain id={id} /></div></Pane>
                : sending ? <Pane level="glass-strong" className="grid gap-5"><Heading className="!mb-0">{a.status === "approved" ? "Approved. Now send it" : a.status === "confirmation_pending" ? "Waiting for their confirmation" : "It didn’t go through"}</Heading>{p.approval && a.status === "approved" && !p.submissions.some((s) => s.status === "submit_pressed") && <div className="flex flex-wrap items-center gap-3"><Undo id={id} until={p.approval.effective_at} /><p className="small text-soft">Take it back to change anything.</p></div>}</Pane>
                  : <Pane level="glass-strong" className="grid gap-5"><Heading className="!mb-0">{sent ? "It’s with them" : APP.map[a.status][0]}</Heading>{sent && <Facts rows={[["Sent", <When key="s" at={sent.confirmed_at} as="time" />], ["How", HOW[sent.method]], ["Confirmed by", sent.confirmation_source && SAW[sent.confirmation_source]], ["They said", sent.confirmation_detail], ["Reference", sent.external_application_id], ["Page", <OutLink key="u" href={sent.application_url}>The form you used</OutLink>]]} />}<WhatHappened id={id} status={a.status} />{a.status === "interview" && <div><ButtonLink href="/interviews" tone="solid">Prepare for the interview</ButtonLink></div>}</Pane>}
        </div>
      </div>
      {sending && <section aria-label="Send it" className="mb-16 max-w-4xl"><SendPanel id={id} company={a.company_name} methods={p.methods} paired={!!ext} last={p.submissions[0] ?? null} kit={kitOf(p)} until={p.approval?.effective_at ?? null} /></section>}
      {started && <section aria-label="What they’d get" className="glass fold p-5 sm:p-8 2xl:p-10"><PackView p={p} tools={review ? {
        resume: <DocTools appId={id} kind="resume" current={a.resume_id} jobId={a.job_id} claude={claude} choices={resumes.map((r) => ({ id: r.id, title: r.title, about: r.job_title ? `For ${r.job_title}` : "For any job" }))} />,
        letter: <DocTools appId={id} kind="letter" current={a.cover_letter_id} jobId={a.job_id} claude={claude} choices={letters.map((l) => ({ id: l.id, title: l.title, about: l.job_title ? `For ${l.job_title} at ${l.company_name}` : plural(l.paragraphs.length, "paragraph") }))} />,
        answers: p.formKnown && p.answers.length ? <AnswerForm appId={id} answers={p.answers} /> : undefined, details: <><PortfolioSwitch appId={id} on={a.include_portfolio} link={!!p.snapshot.applicant.portfolio} /><p className="small mt-5 text-soft">These come from <Link href="/profile" className="link">your profile</Link>. Change them there and they change here.</p></>,
      } : {}} /></section>}
      <div className="mt-16 grid items-start gap-x-14 gap-y-12 border-t pt-10 lg:grid-cols-12">
        <section className="lg:col-span-7"><Heading>What’s happened</Heading><History events={p.events} /></section>
        <Pane className="grid gap-10 lg:col-span-5">
          <section><Heading as="h3">Someone to write to</Heading>{contact ? <><Person name={contact.full_name} title={contact.title} why={why} email={address ?? null} /><div className="mt-4 flex flex-wrap gap-2">{address && !contact.blocked && <WriteToContact emailId={address.id} name={contact.full_name.split(" ")[0]!} jobId={a.job_id} appId={id} claude={claude} />}<ButtonLink href={`/companies/${a.company_id}?job=${a.job_id}#people`} size="sm" tone="quiet">{address ? "Everyone we know there" : "Find their address"}</ButtonLink></div></> : a.company_id ? <><p className="text-soft">Nobody yet. A short note to the person hiring can get an application read.</p><ButtonLink href={`/companies/${a.company_id}?job=${a.job_id}#people`} size="sm" className="mt-4">Find who’s hiring</ButtonLink></> : <p className="text-soft">We don’t know enough about this company to find people there.</p>}</section>
          <AddNote id={id} />
          {!["confirmation_pending", "preparing"].includes(a.status) && <div className="-ml-3.5"><DeleteApplication id={id} title={a.title} /></div>}
        </Pane>
      </div>
      {review && <Decide id={id} hash={p.hash} company={a.company_name} blockers={p.blockers} />}
    </>
  );
}
