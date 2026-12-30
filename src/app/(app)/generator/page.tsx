import Link from "next/link";
import { Pills } from "@/components/pills";
import { Poll } from "@/components/poll";
import { Working } from "@/components/seal";
import { Selection } from "@/components/selection";
import { ButtonLink, Empty, Heading, Masthead, Pane } from "@/components/ui";
import { When } from "@/components/when";
import { counted, plural } from "@/lib/format";
import { requireViewer } from "@/server/auth";
import { isConfigured } from "@/server/env";
import { word } from "@/server/page";
import { listApplications } from "@/server/services/applications";
import { balances } from "@/server/services/billing";
import { listJobs } from "@/server/services/jobs";
import { usableClaims } from "@/server/services/profile";
import { SavedJobs } from "./saved";

export const metadata = { title: "Application packs" };
export default async function Packs({ searchParams }: PageProps<"/generator">) {
  const v = await requireViewer(), page = Number(word((await searchParams).page)) || 1;
  const [apps, saved, credits, claims] = await Promise.all([listApplications(v.userId, ["preparing", "ready_for_review"]), listJobs(v.userId, { stage: "saved", sort: "match", page }), balances(v.userId), usableClaims(v.userId)]);
  const ready = apps.filter((a) => a.status === "ready_for_review"), busy = apps.filter((a) => a.status === "preparing"), left = credits.find((c) => c.bucket === "application_packs")!, claude = isConfigured("anthropic");
  const title = ready.length ? `${counted(ready.length, "application is", "applications are")} ready to read.` : busy.length ? `Putting ${counted(busy.length, "application").toLowerCase()} together.` : saved.total ? `${counted(saved.total, "saved job")}, ready when you are.` : "Pick the jobs worth doing properly.";
  return (
    <Selection>
      <Masthead title={title} actions={ready.length ? <ButtonLink href="/approvals" tone="solid">Read and decide</ButtonLink> : !saved.total && !busy.length ? <ButtonLink href="/jobs" tone="solid">Find jobs</ButtonLink> : null}>
        A pack is everything one employer needs: a resume cut to the job, a letter, and answers to the questions on their form. You read it all before anything is sent.
      </Masthead>
      {busy.length > 0 && <Poll />}
      <div className="grid items-start gap-x-14 gap-y-12 lg:grid-cols-[minmax(0,1fr)_minmax(17rem,21rem)]">
        <div className="grid min-w-0 gap-12">
          {busy.length > 0 && <section><Heading>Being prepared</Heading><ul className="grid gap-3">{busy.map((a) => (
            <li key={a.id} className="glass fold flex items-start gap-4 p-5 sm:px-7"><Working size={30} className="mt-0.5" /><div><p className="title-sm">{a.title}</p><p>{a.company_name}</p><p className="small mt-1 text-soft">Checking it’s still open, then building the resume, {claude ? "writing the letter" : "leaving room for your letter"} and filling in the form. Started <When at={a.updated_at} />. You can leave this page.</p></div></li>
          ))}</ul></section>}
          {ready.length > 0 && <section><Heading>Ready to read</Heading><ul className="divide-y border-y">{ready.map((a) => (
            <li key={a.id} className="grid gap-x-6 gap-y-3 py-6 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-start"><div><h3 className="title"><Link href={`/approvals?show=${a.id}`} className="underline-offset-4 hover:underline">{a.title}</Link></h3><p>{a.company_name}, <span className="text-soft">ready <When at={a.updated_at} /></span></p>{a.prepare_error && <p className="small mt-1.5 max-w-prose text-soft">{a.prepare_error}</p>}</div><ButtonLink href={`/applications/${a.id}`} size="sm" className="justify-self-start">Open it</ButtonLink></li>
          ))}</ul></section>}
          {saved.jobs.length > 0 ? <section><Heading aside={saved.pages > 1 && <span className="small text-soft">Best matches first</span>}>{ready.length || busy.length ? "Saved, not started" : "Best matches first"}</Heading><SavedJobs jobs={saved.jobs} credits={claims.length ? left.remaining : 0} />
            {saved.pages > 1 && <div className="mt-6"><Pills label="Pages" items={Array.from({ length: saved.pages }, (_, i) => ({ text: String(i + 1), href: `/generator?page=${i + 1}`, on: saved.page === i + 1 }))} /></div>}</section>
            : <Empty title={ready.length || busy.length ? "Nothing else is saved." : "Your list is empty."} action={<ButtonLink href="/jobs">Find jobs to save</ButtonLink>}>Save a job from the search and it waits here until you want to apply.</Empty>}
        </div>
        <aside className="grid gap-6 lg:-mt-16">
          <Pane level="glass-strong"><p className="text-soft">Left this month</p><p className="mt-1"><span className="tnum display-2">{left.remaining}</span> <span className="text-soft">of {plural(left.allowance, "pack")}</span></p>
            <p className="mt-4 text-soft">One pack is one job, however often you change it. If a vacancy turns out to be closed or fake, you get it back.</p>{!left.remaining && <ButtonLink href="/billing" size="sm" className="mt-5">See the plans</ButtonLink>}</Pane>
          {!claims.length && <Pane><Heading as="h3">Confirm something first</Heading><p className="text-soft">Packs are built only from what you’ve confirmed, and there’s nothing confirmed yet.</p><ButtonLink href="/proof" size="sm" tone="solid" className="mt-4">Open your proof vault</ButtonLink></Pane>}
        </aside>
      </div>
    </Selection>
  );
}
