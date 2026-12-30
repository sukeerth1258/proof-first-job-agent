"use client";
import { Bookmark, BookmarkCheck, PenLine, RefreshCw } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import type { MouseEvent } from "react";
import { Score } from "@/components/match";
import { Pick, PickAll, Tray, type Picked } from "@/components/selection";
import { APP, JOB } from "@/components/status";
import { useAct } from "@/components/toast";
import { buttonClass, Select, Tag } from "@/components/ui";
import { When } from "@/components/when";
import { cx, plural, salaryText } from "@/lib/format";
import { SORTS, whereText, writeFilters } from "@/lib/job-filters";
import { LABELS } from "@/lib/profile";
import type { AppStatus } from "@/server/services/applications";
import type { JobFilters, ListedJob } from "@/server/services/jobs";
import { prepareJobs, recheckJobs, saveJobs } from "./job-actions";

const item = (j: ListedJob): Picked => ({ id: j.id, title: j.title, sub: j.company_name });
export function JobRows({ jobs, total, filters }: { jobs: ListedJob[]; total: number; filters: JobFilters }) {
  const router = useRouter(), here = useSearchParams(), open = here.get("job"), { act, busy } = useAct();
  // On a wide screen a job opens beside the list. Anywhere else, or with a modifier key, it's an ordinary link.
  const peek = (e: MouseEvent, id: string) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button || !matchMedia("(min-width: 80rem)").matches) return;
    e.preventDefault();
    const q = new URLSearchParams(here); q.set("job", id); router.push(`/jobs?${q}`, { scroll: false });
  };
  return (
    <>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-x-6 gap-y-3 px-1">
        <PickAll items={jobs.map(item)} />
        <div className="flex items-center gap-5"><p className="tnum whitespace-nowrap" role="status">{plural(total, "job")}</p>
          <label className="flex items-center gap-2"><span className="sr-only">Order</span><Select className="!w-auto !rounded-full !py-1.5" value={filters.sort ?? "best"} onChange={(e) => router.push(`/jobs?${writeFilters({ ...filters, page: undefined, sort: e.target.value as keyof typeof SORTS })}`, { scroll: false })}>{Object.entries(SORTS).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</Select></label></div>
      </div>
      <ul className="glass fold @container divide-y overflow-clip">{jobs.map((j) => {
        const where = whereText(j), pay = salaryText(j), asked = j.match.matched.length + j.match.missing.length;
        return (
          <li key={j.id} className={cx("relative grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 px-4 py-5 transition-colors sm:px-6 @3xl:grid-cols-[auto_minmax(0,1fr)_14rem_5.5rem] @3xl:gap-x-7", open === j.id && "bg-wash")}>
            {open === j.id && <span aria-hidden="true" className="absolute inset-y-0 left-0 w-1 bg-accent" />}
            <Pick item={item(j)} className="mt-0.5 self-start" />
            <div className="grid min-w-0 content-start gap-2">
              <div><h2 className="title [overflow-wrap:anywhere]"><Link href={`/jobs/${j.id}`} onClick={(e) => peek(e, j.id)} aria-current={open === j.id ? "true" : undefined} className="underline-offset-4 hover:underline">{j.title}</Link></h2><p>{j.company_name}{where && <span className="text-soft">, {where}</span>}</p></div>
              <p className="small line-clamp-2 max-w-[78ch] text-soft max-sm:hidden">{j.snippet}</p>
              <div className="flex flex-wrap items-center gap-2">{j.application_id && j.application_status !== "saved" && <Link href={`/applications/${j.application_id}`} className="rounded-full"><APP.Chip of={j.application_status as AppStatus} /></Link>}<JOB.Chip of={j.verification_status} />{j.employment_type && j.employment_type !== "full_time" && <Tag>{LABELS[j.employment_type]}</Tag>}{pay && <Tag>{pay}</Tag>}</div>
            </div>
            <Score score={j.match.score} recommendation={j.match.recommendation} className="col-start-2 mt-4 self-start @3xl:col-start-auto @3xl:mt-1">{asked > 0 && `${j.match.matched.length} of ${asked} skills`}</Score>
            <div className="col-start-2 mt-2 flex items-center justify-between gap-2 @3xl:col-start-auto @3xl:mt-0 @3xl:flex-col @3xl:items-end @3xl:justify-start"><span className="small whitespace-nowrap text-soft"><When at={j.posted_at} as="short" /></span>
              <button type="button" disabled={busy} aria-pressed={j.saved} aria-label={`${j.saved ? "Take off your list" : "Save"}: ${j.title}`} title={j.saved ? "Saved" : "Save"} onClick={() => void saveJobs(act, [j.id], !j.saved, j.title)} className={buttonClass({ tone: "quiet", size: "icon-sm" }, "@3xl:-mr-2")}>{j.saved ? <BookmarkCheck size={19} /> : <Bookmark size={19} />}</button></div>
          </li>
        );
      })}</ul>
      <Tray noun="job" actions={[
        { label: "Prepare applications", icon: <PenLine size={16} />, tone: "solid", max: 20, run: (l) => prepareJobs(act, l.map((x) => x.id)) },
        { label: "Save", icon: <Bookmark size={16} />, run: (l) => saveJobs(act, l.map((x) => x.id), true) },
        { label: "Check again", icon: <RefreshCw size={16} />, max: 10, keep: true, run: (l) => recheckJobs(act, l.map((x) => x.id)) },
      ]} />
    </>
  );
}
