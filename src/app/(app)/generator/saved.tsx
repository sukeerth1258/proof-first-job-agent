"use client";
import { PenLine, Trash2 } from "lucide-react";
import Link from "next/link";
import { Score } from "@/components/match";
import { Pick, PickAll, Tray, type Picked } from "@/components/selection";
import { JOB } from "@/components/status";
import { useAct } from "@/components/toast";
import { Button } from "@/components/ui";
import { whereText } from "@/lib/job-filters";
import type { ListedJob } from "@/server/services/jobs";
import { prepareJobs, saveJobs } from "../jobs/job-actions";

const DEAD = ["closed", "expired", "suspicious"], item = (j: ListedJob): Picked => ({ id: j.id, title: j.title, sub: j.company_name });
/** Saved jobs that haven't been started. Ones that have closed can only be taken off. */
export function SavedJobs({ jobs, credits }: { jobs: ListedJob[]; credits: number }) {
  const { act, busy } = useAct(), open = jobs.filter((j) => !DEAD.includes(j.verification_status));
  return (
    <>
      {open.length > 1 && <div className="mb-3 px-1"><PickAll items={open.map(item)} noun="every open job" /></div>}
      <ul className="glass fold @container divide-y overflow-clip">{jobs.map((j) => {
        const dead = DEAD.includes(j.verification_status), where = whereText(j), asked = j.match.matched.length + j.match.missing.length;
        return (
          <li key={j.id} className="grid grid-cols-[auto_minmax(0,1fr)] items-start gap-x-4 gap-y-3 px-4 py-5 sm:px-6 @2xl:grid-cols-[auto_minmax(0,1fr)_13rem_auto] @2xl:gap-x-6">
            <Pick item={item(j)} className="mt-0.5" />
            <div className="grid gap-1.5"><div><h3 className="title-sm [overflow-wrap:anywhere]"><Link href={`/jobs/${j.id}`} className="underline-offset-4 hover:underline">{j.title}</Link></h3><p>{j.company_name}{where && <span className="text-soft">, {where}</span>}</p></div>
              {dead ? <div><JOB.Chip of={j.verification_status} /></div> : j.prepare_error && <p className="small max-w-prose text-alarm">We stopped last time. {j.prepare_error}</p>}</div>
            <Score score={j.match.score} recommendation={j.match.recommendation} size={48} className="@max-2xl:col-start-2">{asked > 0 && `${j.match.matched.length} of ${asked} skills`}</Score>
            <div className="@max-2xl:col-start-2">{dead ? <Button size="sm" tone="quiet" busy={busy} onClick={() => void saveJobs(act, [j.id], false)}>Take it off</Button> : <Button size="sm" busy={busy} disabled={!credits} title={credits ? undefined : "You’ve used this month’s application packs"} icon={<PenLine size={16} />} onClick={() => void prepareJobs(act, [j.id])}>Prepare</Button>}</div>
          </li>
        );
      })}</ul>
      <Tray noun="job" actions={[
        { label: "Prepare applications", icon: <PenLine size={16} />, tone: "solid", max: Math.min(20, credits), run: (l) => prepareJobs(act, l.map((x) => x.id)) },
        { label: "Take off my list", icon: <Trash2 size={16} />, run: (l) => saveJobs(act, l.map((x) => x.id), false) },
      ]} />
    </>
  );
}
