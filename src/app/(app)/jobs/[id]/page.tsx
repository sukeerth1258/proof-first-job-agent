import type { Metadata } from "next";
import { Prose } from "@/components/prose";
import { Heading, OutLink, Pane } from "@/components/ui";
import { requireViewer } from "@/server/auth";
import { load } from "@/server/page";
import { getJob } from "@/server/services/jobs";
import { HowMatch, JobFacts, JobHead, WhoHires, WhyStatus } from "../job-view";

export const metadata: Metadata = { title: "Job" };
export default async function JobPage({ params }: PageProps<"/jobs/[id]">) {
  const v = await requireViewer(), { id } = await params, j = await load(id, () => getJob(v.userId, id));
  return (
    <div className="grid items-start gap-x-14 gap-y-10 lg:grid-cols-[minmax(0,1fr)_minmax(19rem,25rem)]">
      <div className="grid min-w-0 gap-12">
        <JobHead j={j} big />
        <section className="border-t pt-8"><Heading aside={<OutLink href={j.url}>Read the original</OutLink>}>What they say</Heading><Prose text={j.description} /></section>
      </div>
      <aside className="grid gap-7 max-lg:order-none lg:mt-10"><Pane level="glass-strong"><HowMatch j={j} /></Pane><Pane><WhyStatus j={j} /></Pane><Pane><JobFacts j={j} /><div className="mt-6"><WhoHires j={j} /></div></Pane></aside>
    </div>
  );
}
