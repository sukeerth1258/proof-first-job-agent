import { Selection } from "@/components/selection";
import { JOB, SOURCE } from "@/components/status";
import { ButtonLink, Empty, Heading, Masthead, OutLink } from "@/components/ui";
import { When } from "@/components/when";
import { counted, plural } from "@/lib/format";
import { requireViewer } from "@/server/auth";
import { listJobs, listSources, type ListedJob, type Source } from "@/server/services/jobs";
import { Checked } from "./list";

export const metadata = { title: "Job verification" };
const ORDER: ListedJob["verification_status"][] = ["suspicious", "closed", "expired", "needs_review", "unverified", "likely_genuine", "verified"], BAD = ["suspicious", "closed", "expired"];
export default async function Verification() {
  const v = await requireViewer(), first = await listJobs(v.userId, { mine: true, sort: "newest" }), rest = await Promise.all(Array.from({ length: Math.min(first.pages, 5) - 1 }, (_, i) => listJobs(v.userId, { mine: true, sort: "newest", page: i + 2 })));
  const jobs = [first, ...rest].flatMap((r) => r.jobs), sources = await listSources(), groups = ORDER.map((status) => ({ status, jobs: jobs.filter((j) => j.verification_status === status) })).filter((g) => g.jobs.length);
  const bad = jobs.filter((j) => BAD.includes(j.verification_status)).length, good = jobs.filter((j) => j.verification_status === "verified").length;
  return (
    <Selection>
      <Masthead title={!jobs.length ? "Save a job and we’ll keep checking it." : bad ? `${counted(bad, "job")} on your list ${bad === 1 ? "isn’t" : "aren’t"} worth your time.` : good === jobs.length ? (good === 1 ? "Your saved job is genuine and still open." : `All ${good} of your jobs are genuine and still open.`) : `${counted(good, "job")} verified, ${jobs.length - good} not certain.`}>
        We go back to where each job was published, and tell you what we found and what we couldn’t tell.
      </Masthead>
      {jobs.length ? <Checked groups={groups} /> : <Empty title="Nothing on your list yet." action={<ButtonLink href="/jobs" tone="solid">Find jobs</ButtonLink>}>Every job in search has already been checked once. The ones you save are checked again while you decide.</Empty>}
      <section id="sources" className="mt-20 border-t pt-12"><Heading>Where the jobs come from</Heading><p className="mb-8 max-w-[62ch] text-soft">An employer’s own board is the best evidence there is. Job sites copy adverts from elsewhere, so a job found only there can’t be marked verified.</p>
        <ul className="divide-y border-y">{sources.map((s) => <SourceRow key={s.id} s={s} />)}</ul></section>
      <section className="mt-20"><Heading>What each result means</Heading><dl className="grid gap-x-12 gap-y-5 sm:grid-cols-2 lg:max-w-4xl">{[...ORDER].reverse().map((k) => <div key={k} className="grid gap-1.5"><dt><JOB.Chip of={k} /></dt><dd className="text-soft">{JOB.map[k][3]}.</dd></div>)}</dl></section>
    </Selection>
  );
}
function SourceRow({ s }: { s: Source }) {
  const on = s.boards.filter((b) => b.enabled), status = !s.enabled ? null : ["ok", "partial", "failed", "not_configured"].includes(s.last_status ?? "") ? (s.last_status as "ok") : null;
  return (
    <li className="grid gap-x-10 gap-y-3 py-7 md:grid-cols-[14rem_minmax(0,1fr)_auto]">
      <div><h3 className="title">{s.name}</h3><p className="small text-soft">{s.kind === "ats_board" ? "Employers’ own boards" : "Job site"}</p></div>
      <div className="max-w-[62ch]"><p>{s.coverage}</p>
        {s.last_error && status !== "ok" && <p className="mt-1.5 text-soft">{s.last_error}</p>}
        {on.length > 0 && <details className="mt-3"><summary className="link w-fit">{plural(on.length, "company", "companies")} on it</summary><ul className="mt-3 grid gap-x-8 gap-y-1.5 sm:grid-cols-2">{on.map((b) => <li key={b.id} className="flex items-baseline justify-between gap-3"><span>{b.company}</span><span className={b.status === "failed" ? "small text-alarm" : "small tnum text-soft"}>{b.status === "failed" ? "Couldn’t read it" : b.synced ? <>{b.count} open, <When at={b.synced} /></> : "Not read yet"}</span></li>)}</ul></details>}
        {s.docs_url && <p className="mt-2"><OutLink href={s.docs_url} className="link small">About this source</OutLink></p>}</div>
      <div className="grid content-start gap-1.5 md:justify-items-end">{!s.enabled ? <span className="text-soft">Switched off</span> : status ? <SOURCE.Chip of={status} /> : <span className="text-soft">Not checked yet</span>}{s.last_run_at && <span className="small text-soft"><When at={s.last_run_at} /></span>}</div>
    </li>
  );
}
