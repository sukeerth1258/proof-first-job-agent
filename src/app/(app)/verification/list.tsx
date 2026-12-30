"use client";
import { PenLine, RefreshCw } from "lucide-react";
import Link from "next/link";
import { Pick, PickAll, Tray, type Picked } from "@/components/selection";
import { JOB, Reasons } from "@/components/status";
import { useAct } from "@/components/toast";
import { Button } from "@/components/ui";
import { When } from "@/components/when";
import { whereText } from "@/lib/job-filters";
import type { ListedJob } from "@/server/services/jobs";
import { prepareJobs, recheckJobs } from "../jobs/job-actions";

export function Checked({ groups }: { groups: { status: ListedJob["verification_status"]; jobs: ListedJob[] }[] }) {
  const { act, busy } = useAct(), item = (j: ListedJob): Picked => ({ id: j.id, title: j.title, sub: j.company_name });
  return (
    <>
      <PickAll items={groups.flatMap((g) => g.jobs.map(item))} noun="all of these" />
      <div className="mt-6 grid gap-12">{groups.map((g) => (
        <section key={g.status} aria-labelledby={`s-${g.status}`} className="grid gap-x-10 gap-y-4 lg:grid-cols-[15rem_minmax(0,1fr)]">
          <header className="lg:sticky lg:top-36 lg:self-start"><h2 id={`s-${g.status}`} className="display-2">{JOB.map[g.status][0]}</h2><p className="mt-1.5 max-w-[34ch] text-soft">{JOB.map[g.status][3]}.</p></header>
          <ul className="glass fold divide-y">{g.jobs.map((j) => (
            <li key={j.id} className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-3 p-5 sm:px-7">
              <Pick item={item(j)} className="mt-0.5 self-start" />
              <div className="grid gap-3"><div className="flex flex-wrap items-start justify-between gap-x-5 gap-y-1"><div className="min-w-0"><h3 className="title-sm"><Link href={`/jobs/${j.id}`} className="underline-offset-4 hover:underline">{j.title}</Link></h3><p className="text-soft">{[j.company_name, whereText(j)].filter(Boolean).join(", ")}</p></div><span className="small text-soft">{j.verified_at ? <>Checked <When at={j.verified_at} /></> : "Not checked yet"}</span></div>
                <Reasons list={j.verification_reasons} className="small" />
                <div><Button size="sm" disabled={busy} icon={<RefreshCw size={15} />} onClick={() => void recheckJobs(act, [j.id])}>Check again</Button></div></div>
            </li>
          ))}</ul>
        </section>
      ))}</div>
      <Tray noun="job" actions={[{ label: "Check again", icon: <RefreshCw size={16} />, tone: "solid", max: 10, run: (l) => recheckJobs(act, l.map((x) => x.id)) }, { label: "Prepare applications", icon: <PenLine size={16} />, max: 20, run: (l) => prepareJobs(act, l.map((x) => x.id)) }]} />
    </>
  );
}
