import { ChevronLeft, ChevronRight, Maximize2, X } from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";
import { Prose } from "@/components/prose";
import { Selection } from "@/components/selection";
import { ButtonLink, buttonClass, Empty, Heading, Note } from "@/components/ui";
import { cx } from "@/lib/format";
import { readFilters, writeFilters } from "@/lib/job-filters";
import { requireViewer } from "@/server/auth";
import { missingCredentials } from "@/server/env";
import { maybe, uuid } from "@/server/page";
import { getJob, listJobs, listSources, type JobFilters, type SourceResult } from "@/server/services/jobs";
import { getProfile } from "@/server/services/profile";
import { usableClaims } from "@/server/services/profile";
import { JobBones, ListBones } from "./bones";
import { HowMatch, JobFacts, JobHead, WhoHires, WhyStatus } from "./job-view";
import { JobRows } from "./rows";
import { JobSearch, OnceSearched, SearchState, type SourceInfo } from "./search";

export const metadata = { title: "Find jobs" };
export default async function Jobs({ searchParams }: PageProps<"/jobs">) {
  const v = await requireViewer(), params = await searchParams, f = readFilters(params), job = uuid(params.job);
  const [sources, { preferences }] = await Promise.all([listSources(), getProfile(v.userId)]), qs = writeFilters(f);
  const info: SourceInfo[] = sources.filter((s) => s.enabled).map((s) => ({ id: s.id, name: s.name, coverage: s.coverage, at: s.last_run_at, status: (s.id === "adzuna" || s.id === "jsearch") && missingCredentials(s.id).length ? "not_configured" as const : s.last_status as SourceResult["status"] | null, note: s.last_error, boards: s.boards.filter((b) => b.enabled).length }));
  return (
    <SearchState><Selection>
      <JobSearch filters={f} sources={info} roles={preferences.roles} />
      <div className={cx("grid items-start gap-7", job && "xl:grid-cols-[minmax(0,1fr)_minmax(27rem,34rem)]")}>
        <div className="min-w-0"><Suspense key={qs} fallback={<ListBones />}><Results userId={v.userId} f={f} /></Suspense></div>
        {job && (
          <aside aria-label="Job details" className="glass-strong fold scroll-quiet sticky top-36 max-h-[calc(100dvh-10.5rem)] overflow-y-auto overscroll-contain p-7 max-xl:hidden">
            <Suspense key={job} fallback={<JobBones />}><Beside userId={v.userId} id={job} back={`/jobs${qs && `?${qs}`}`} /></Suspense>
          </aside>
        )}
      </div>
    </Selection></SearchState>
  );
}
async function Results({ userId, f }: { userId: string; f: JobFilters }) {
  const [r, claims] = await Promise.all([listJobs(userId, f), usableClaims(userId)]);
  if (!r.total) return f.saved ? <Empty title="You haven’t saved any jobs yet." action={<ButtonLink href="/jobs" tone="solid">Look at jobs</ButtonLink>}>Press the bookmark on a job and it’s kept here and on your list of applications.</Empty>
    : <OnceSearched meanwhile={<ListBones />}><Empty title="Nothing here matches yet." action={writeFilters(f) ? <ButtonLink href="/jobs">Clear the search</ButtonLink> : null}>Press Search to ask every source now. If that finds nothing, try fewer words, another country, or a longer time.</Empty></OnceSearched>;
  const page = (n: number) => `/jobs?${writeFilters({ ...f, page: n })}`;
  return (
    <>
      {!claims.length && <Note className="mb-5">We can’t say how well you match until you’ve added what you’ve done. <Link href="/proof" className="link">Fill in your proof vault</Link></Note>}
      <JobRows jobs={r.jobs} total={r.total} filters={f} />
      {r.pages > 1 && <nav aria-label="Pages" className="mt-6 flex items-center justify-between gap-4">
        {r.page > 1 ? <Link href={page(r.page - 1)} className={buttonClass({})}><ChevronLeft size={17} aria-hidden="true" />Back a page</Link> : <span />}
        <span className="tnum text-soft">Page {r.page} of {r.pages.toLocaleString("en-IN")}</span>
        {r.page < r.pages ? <Link href={page(r.page + 1)} className={buttonClass({})}>More jobs<ChevronRight size={17} aria-hidden="true" /></Link> : <span />}
      </nav>}
    </>
  );
}
async function Beside({ userId, id, back }: { userId: string; id: string; back: string }) {
  const j = await maybe(() => getJob(userId, id));
  if (!j) return <Empty title="That job isn’t here any more." action={<ButtonLink href={back} scroll={false}>Close</ButtonLink>} />;
  return (
    <div className="grid gap-9">
      <JobHead j={j} tools={<span className="-mt-1.5 -mr-2 flex"><Link href={`/jobs/${id}`} aria-label="Open on its own page" title="Open on its own page" className={buttonClass({ tone: "quiet", size: "icon-sm" })}><Maximize2 size={17} /></Link><Link href={back} scroll={false} aria-label="Close" className={buttonClass({ tone: "quiet", size: "icon-sm" })}><X size={19} /></Link></span>} />
      <JobFacts j={j} /><WhyStatus j={j} /><HowMatch j={j} /><div><WhoHires j={j} /></div>
      <section><Heading>What they say</Heading><Prose text={j.description} /></section>
    </div>
  );
}
