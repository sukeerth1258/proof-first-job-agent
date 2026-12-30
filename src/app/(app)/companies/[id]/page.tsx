import type { Metadata } from "next";
import Link from "next/link";
import { ExternalLink } from "lucide-react";
import { Person } from "@/components/person";
import { Poll } from "@/components/poll";
import { COMPANY, JOB, Reasons } from "@/components/status";
import { Empty, Heading, Note, OutLink, Pane } from "@/components/ui";
import { When } from "@/components/when";
import { FAMILY_NAME, familyOf, relevance, type Family } from "@/lib/roles";
import { domainOf } from "@/lib/text";
import { requireViewer } from "@/server/auth";
import { isConfigured } from "@/server/env";
import { load, maybe, uuid } from "@/server/page";
import { getCompany, type Fact, type Leader } from "@/server/services/companies";
import { listContacts } from "@/server/services/contacts";
import { getJob, type ListedJob } from "@/server/services/jobs";
import { AddPerson, FindPeople, Research, Website } from "../tools";

export const metadata: Metadata = { title: "Company" };
const FACT: [string, string][] = [["industry", "Industry"], ["headquarters", "Head office"], ["founded", "Founded"], ["size", "Size"]];
export default async function CompanyPage({ params, searchParams }: PageProps<"/companies/[id]">) {
  const v = await requireViewer(), { id } = await params, jobId = uuid((await searchParams).job);
  const [{ company: c, leaders, jobs, departments }, contacts, about] = await Promise.all([load(id, () => getCompany(id)), listContacts(v.userId, { companyId: id }), jobId ? maybe(() => getJob(v.userId, jobId)) : null]);
  const job = about?.company_id === id ? { id: about.id, title: about.title } : null, family: Family = job ? familyOf(about!.title, about!.department) : jobs[0] ? familyOf(jobs[0].title) : "general";
  const running = c.research_status === "queued" || c.research_status === "running", hunter = isConfigured("hunter"), claude = isConfigured("anthropic"), finder = hunter || isConfigured("snov");
  const choices = [...(job ? [job] : []), ...jobs.filter((j) => j.id !== job?.id).slice(0, 25).map((j) => ({ id: j.id, title: j.title }))], inboxes = Object.entries(c.facts).filter(([k]) => k.startsWith("inbox:")).map(([, f]) => f), others = leaders.filter((l) => !contacts.some((x) => x.full_name.toLowerCase() === l.full_name.toLowerCase()));
  return (
    <div className="grid items-start gap-x-14 gap-y-12 lg:grid-cols-[minmax(0,1fr)_minmax(19rem,25rem)]">
      <header className="grid gap-5">
        <div>{c.last_researched_at ? <COMPANY.Chip of={c.verification_status} /> : null}</div>
        <h1 className="display-1">{c.name}</h1>
        {c.description && <p className="max-w-[62ch] text-[1.08rem]">{c.description}{c.facts.description && <Source f={c.facts.description} />}</p>}
        {c.domain ? <div className="flex flex-wrap items-center gap-2.5"><Research id={id} running={running} done={!!c.last_researched_at} /><OutLink href={c.website} button={{ icon: <ExternalLink size={16} /> }}>{c.domain}</OutLink>{c.careers_url && <OutLink href={c.careers_url} button={{ tone: "quiet" }}>Careers page</OutLink>}{c.facts.linkedin && <OutLink href={c.facts.linkedin.value} button={{ tone: "quiet" }}>LinkedIn page</OutLink>}</div>
          : <Pane level="glass-strong"><Website id={id} name={c.name} hunter={hunter} /></Pane>}
        {running && <><Note role="status">We’re reading their website and public records. This page updates by itself.</Note><Poll /></>}
        {!running && c.research_error && <Note tone={c.research_status === "failed" ? "alarm" : "gold"}>{c.research_error}</Note>}
      </header>
      <aside className="grid gap-7 lg:row-span-2 lg:mt-10">
        <Pane level="glass-strong"><Heading aside={c.last_researched_at && <span className="small text-soft">Looked at <When at={c.last_researched_at} /></span>}>What we know</Heading>
          {FACT.some(([k]) => c.facts[k]) || inboxes.length ? <dl className="grid gap-4">{FACT.map(([k, name]) => c.facts[k] && <div key={k}><dt className="small text-soft">{name}</dt><dd>{c.facts[k].value}<Source f={c.facts[k]} /></dd></div>)}{inboxes.map((f) => <div key={f.value}><dt className="small text-soft">Shared inbox</dt><dd className="break-all">{f.value}<Source f={f} /></dd></div>)}</dl>
            : <p className="text-soft">{c.last_researched_at ? "They publish very little about themselves, and public records don’t have them." : "Nothing yet. We haven’t looked into them."}</p>}</Pane>
        {c.verification_reasons.length > 0 && <Pane><Heading>Is it a real company?</Heading><Reasons list={c.verification_reasons} /></Pane>}
        <Pane><Heading aside={jobs.length > 0 && <Link href={`/jobs?company=${encodeURIComponent(c.name)}`} className="link small">See them all</Link>}>{jobs.length ? "Open now" : "Nothing open that we know of"}</Heading>
          {jobs.length > 0 && <ul className="grid gap-3.5">{jobs.slice(0, 6).map((j) => <li key={j.id}><Link href={`/jobs/${j.id}`} className="font-semibold underline-offset-4 hover:underline">{j.title}</Link><p className="small text-soft">{[j.location, JOB.map[j.verification_status as ListedJob["verification_status"]][0].toLowerCase()].filter(Boolean).join(", ")}</p></li>)}</ul>}
          {departments.length > 0 && <div className="mt-6 border-t pt-5"><h3 className="mb-3 font-semibold">Where they’re hiring most</h3><ul className="grid gap-2">{departments.slice(0, 6).map((d) => <li key={d.name} className="grid gap-1"><span className="flex justify-between gap-3"><span className="min-w-0 truncate">{d.name}</span><span className="tnum text-soft">{d.n}</span></span><span className="h-1.5 overflow-hidden rounded-full bg-wash" aria-hidden="true"><span className="block h-full rounded-full bg-accent" style={{ width: `${(d.n / departments[0]!.n) * 100}%` }} /></span></li>)}</ul></div>}</Pane>
      </aside>
      <div className="grid gap-12">
        <section id="people"><Heading aside={<AddPerson companyId={id} />}>Who to write to</Heading>
          <FindPeople companyId={id} job={job} family={family} hunter={hunter} />
          {contacts.length > 0 && <ul className="mt-6 divide-y border-t">{contacts.map((x) => <Person key={x.id} c={x} family={family} jobs={choices} claude={claude} finder={finder} />)}</ul>}
        </section>
        {(others.length > 0 || c.last_researched_at) && <section><Heading>{others.length ? "Who runs it" : "Nobody named in public"}</Heading>
          {others.length ? <ul className="grid gap-x-10 gap-y-5 sm:grid-cols-2">{others.map((l) => <LeaderItem key={l.id} l={l} family={family} />)}</ul> : <Empty title="Their site doesn’t name anyone we could use." className="!py-0">Many companies don’t. You can still write to a shared inbox, or add someone you know.</Empty>}</section>}
      </div>
    </div>
  );
}
const Source = ({ f }: { f: Fact }) => <span className="small block text-soft"><OutLink href={f.url}>{f.source}</OutLink>, <When at={f.checkedAt} /></span>;
function LeaderItem({ l, family }: { l: Leader; family: Family }) {
  const why = relevance(l.title, family);
  return <li><h3 className="title-sm">{l.full_name}</h3><p>{l.title}</p>{why && family !== "general" && why.tier < 3 && <p className="small text-soft">Close to {FAMILY_NAME[family].toLowerCase()} hiring.</p>}<p className="small text-soft"><OutLink href={l.source_url}>{l.source_kind === "wikidata" ? "Wikidata" : domainOf(l.source_url) ?? "Source"}</OutLink>, <When at={l.last_checked_at} /></p></li>;
}
