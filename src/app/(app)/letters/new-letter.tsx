"use client";
import { MailPlus } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { SheetButton } from "@/components/dialog";
import type { JobChoice } from "@/components/person";
import { useAct } from "@/components/toast";
import { Button, Check, Field, Note, Select } from "@/components/ui";
import { rpc } from "@/lib/rpc";
import { leftOut } from "../resumes/new-resume";

export function NewLetter({ jobs, claude }: { jobs: JobChoice[]; claude: boolean }) {
  const router = useRouter(), { act, busy } = useAct(), [job, setJob] = useState(jobs[0]?.id ?? ""), [use, setUse] = useState(claude);
  return (
    <SheetButton label="New letter" tone="solid" icon={<MailPlus size={17} />} title="New cover letter" lead="A letter is always for one job, so it can say why you fit that one.">
      {(close) => (!jobs.length ? <Note tone="gold">You haven’t saved a job yet. <Link href="/jobs" className="link">Find one and save it</Link>, then come back.</Note> : (
        <div className="grid gap-6">
          <Field id="l-job" label="Which job is it for?"><Select id="l-job" value={job} onChange={(e) => setJob(e.target.value)}>{jobs.map((j) => <option key={j.id} value={j.id}>{j.title}</option>)}</Select></Field>
          <Check checked={use && claude} disabled={!claude} onChange={(e) => setUse(e.target.checked)} label="Have Claude write a first draft" hint={claude ? "It uses only what you’ve confirmed and what the advert says. Uses one document credit." : "Claude isn’t connected on this site. You’ll get an outline to write in, with your strongest matches in it."} />
          <div><Button tone="solid" busy={busy} onClick={() => void act(() => rpc("letters.create", { jobId: job, useClaude: use && claude }), { working: use && claude ? "Claude is writing it" : "Setting it out", stay: true, done: (r) => ({ title: use && claude ? "Your letter is ready to read" : "Your outline is ready", ...leftOut(r.dropped) }), then: (r) => { close(); router.push(`/letters/${r.id}`); } })}>{use && claude ? "Write it" : "Start it"}</Button></div>
        </div>
      ))}
    </SheetButton>
  );
}
