"use client";
import { FilePlus2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { SheetButton } from "@/components/dialog";
import { TemplatePick } from "@/components/template-pick";
import { useAct } from "@/components/toast";
import { Button, Check, Field, Note, Select } from "@/components/ui";
import type { Template } from "@/lib/documents";
import { plural } from "@/lib/format";
import { rpc } from "@/lib/rpc";
import type { JobChoice } from "@/components/person";

export const leftOut = (dropped: { text: string; why: string }[]) => (dropped.length ? { state: "partial" as const, detail: `We left out ${plural(dropped.length, "line")} that nothing you’ve confirmed supports, such as “${dropped[0]!.text.slice(0, 90)}”.` } : {});
export function NewResume({ jobs, claude, ready }: { jobs: JobChoice[]; claude: boolean; ready: boolean }) {
  const router = useRouter(), { act, busy } = useAct(), [job, setJob] = useState(jobs[0]?.id ?? ""), [use, setUse] = useState(claude), [template, setTemplate] = useState<Template>("classic"), tailor = use && claude && !!job;
  return (
    <SheetButton label="New resume" tone="solid" icon={<FilePlus2 size={17} />} title="New resume" lead="It’s put together from what you’ve confirmed. You can change every word afterwards.">
      {(close) => (!ready ? <Note tone="gold">There’s nothing confirmed to build it from yet. <Link href="/proof" className="link">Add what you’ve done</Link> first.</Note> : (
        <div className="grid gap-6">
          <Field id="r-job" label="Which job is it for?"><Select id="r-job" value={job} onChange={(e) => setJob(e.target.value)}>{jobs.map((j) => <option key={j.id} value={j.id}>{j.title}</option>)}<option value="">Any job</option></Select></Field>
          {!jobs.length && <p className="small -mt-4 text-soft">Save a job and you can make one for it, with your most relevant skills and projects first.</p>}
          <TemplatePick value={template} onChange={setTemplate} name="new-template" />
          <Check checked={tailor} disabled={!claude || !job} onChange={(e) => setUse(e.target.checked)} label="Have Claude tailor the wording" hint={!claude ? "Claude isn’t connected on this site, so we’ll use your own words." : !job ? "Pick a job first." : "It rewords what you’ve confirmed to fit the job. Anything it can’t back up is left out. Uses one document credit."} />
          <div><Button tone="solid" busy={busy} onClick={() => void act(() => rpc("resumes.create", { jobId: job || null, useClaude: tailor, template }), { working: tailor ? "Claude is tailoring it" : "Putting it together", stay: true, done: (r) => ({ title: "Your resume is ready", ...leftOut(r.dropped) }), then: (r) => { close(); router.push(`/resumes/${r.id}`); } })}>Make it</Button></div>
        </div>
      ))}
    </SheetButton>
  );
}
