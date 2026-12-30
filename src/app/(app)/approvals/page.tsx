import { FileText, Mail } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { DecideEmail, Decide } from "@/components/decide";
import { EmailFacts, EmailView } from "@/components/email-view";
import { PackView } from "@/components/pack-view";
import { Poll } from "@/components/poll";
import { Queue, type Waiting } from "@/components/queue";
import { PaneBones } from "@/components/skeleton";
import { JOB } from "@/components/status";
import { ButtonLink, Empty, Heading, Masthead, Note } from "@/components/ui";
import type { JobStatus } from "@/lib/verification";
import { counted } from "@/lib/format";
import { requireViewer } from "@/server/auth";
import { maybe, uuid } from "@/server/page";
import { getPack, listApplications, type Pack } from "@/server/services/applications";
import { listDrafts, reviewEmail, type EmailReview } from "@/server/services/email";

export const metadata = { title: "Approvals" };
export default async function Approvals({ searchParams }: PageProps<"/approvals">) {
  const v = await requireViewer(), show = uuid((await searchParams).show);
  const [apps, drafts] = await Promise.all([listApplications(v.userId, ["ready_for_review", "approved", "preparing"]), listDrafts(v.userId)]), approved = apps.filter((a) => a.status === "approved").length, making = apps.filter((a) => a.status === "preparing").length;
  const items: (Waiting & { kind: "pack" | "email" })[] = [
    ...apps.filter((a) => a.status === "ready_for_review").map((a) => ({ kind: "pack" as const, id: a.id, href: `/approvals?show=${a.id}`, title: a.title, sub: a.company_name, icon: <FileText size={18} />, about: "Application" })),
    // An empty draft isn't asking for a decision yet.
    ...drafts.filter((d) => ["draft", "failed"].includes(d.status) && d.subject.trim() && d.body.trim()).map((d) => ({ kind: "email" as const, id: d.id, href: `/approvals?show=${d.id}`, title: d.to_name ?? d.to_email, sub: d.subject, icon: <Mail size={18} />, about: d.kind === "follow_up" ? "Follow-up email" : "Email" })),
  ];
  const at = Math.max(0, items.findIndex((i) => i.id === show)), top = items[at], after = items[at + 1] ?? (at ? items[0] : undefined), next = after ? after.href : "/approvals";
  if (!top && making) return (
    <>
      <Poll />
      <Masthead title={`${counted(making, "application")} being put together.`}>We’ll show {making === 1 ? "it" : "each one"} here to read as soon as it’s ready. You can leave this page.</Masthead>
      <PaneBones lines={9} className="max-w-3xl" />
    </>
  );
  if (!top) return (
    <>
      <Masthead title="Nothing is waiting for you." actions={approved ? <ButtonLink href="/submit" tone="solid">Send what you’ve approved</ButtonLink> : <ButtonLink href="/generator" tone="solid">Prepare an application</ButtonLink>}>Applications and emails stop here before they leave. You approve, change or skip each one.</Masthead>
      {approved > 0 && <Empty title={`${counted(approved, "approved application")} still to send.`}>Approving doesn’t send anything. The last step is the employer’s own form.</Empty>}
    </>
  );
  // Said, not refreshed: the page mustn't change under someone who is deciding.
  const more = making > 0 && <p role="status" className="mb-6 text-soft">{counted(making, "more application")} {making === 1 ? "is" : "are"} being put together. You’ll see {making === 1 ? "it" : "them"} after this one.</p>;
  const [pack, email] = await Promise.all([top.kind === "pack" ? maybe(() => getPack(v.userId, top.id)) : null, top.kind === "email" ? maybe(() => reviewEmail(v.userId, top.id)) : null]);
  return (
    <>
      <Masthead title={`${counted(items.length, "thing needs", "things need")} your decision.`}>This is exactly what would go out. Nothing leaves until you say so.</Masthead>
      {more}
      <div className="grid items-start gap-x-12 gap-y-8 xl:grid-cols-[17rem_minmax(0,1fr)]">
        {items.length > 1 ? <Queue label="Waiting for you" items={items} current={top.id} /> : <span className="max-xl:hidden" />}
        <div key={top.id} className="min-w-0">{pack ? <PackItem p={pack} next={next} /> : email ? <EmailItem r={email} next={next} /> : <Empty title="This one has just changed." action={<ButtonLink href="/approvals">Look again</ButtonLink>} />}</div>
      </div>
    </>
  );
}
const SHEET = "glass fold p-5 sm:p-8 2xl:p-10";
function Head({ title, children, aside }: { title: string; children: ReactNode; aside: ReactNode }) {
  return <header className="mb-9 flex flex-wrap items-end justify-between gap-x-8 gap-y-4 border-b pb-6"><div className="min-w-0"><h2 className="display-2 [overflow-wrap:anywhere]">{title}</h2><div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-2">{children}</div></div>{aside}</header>;
}
function PackItem({ p, next }: { p: Pack; next: string }) {
  return (
    <>
      <div className={SHEET}>
        <Head title={p.app.title} aside={<Link href={`/jobs/${p.app.job_id}`} className="link">Read the advert again</Link>}><span className="text-[1.1rem]">{p.app.company_name}</span><JOB.Chip of={p.app.verification_status as JobStatus} /></Head>
        {p.app.prepare_error && <Note tone="gold" className="mb-9 max-w-prose">{p.app.prepare_error}</Note>}
        <PackView p={p} />
      </div>
      <Decide id={p.app.id} hash={p.hash} company={p.app.company_name} blockers={p.blockers} editHref={`/applications/${p.app.id}`} next={next} />
    </>
  );
}
function EmailItem({ r, next }: { r: EmailReview; next: string }) {
  const d = r.draft;
  return (
    <>
      <div className={SHEET}>
        <Head title={`To ${d.to_name ?? d.to_email}`} aside={d.job_id ? <Link href={`/jobs/${d.job_id}`} className="link">Read the advert again</Link> : null}><span className="text-[1.1rem]">{[d.to_title, d.company_name].filter(Boolean).join(", ")}</span></Head>
        <div className="grid items-start gap-8 2xl:grid-cols-[minmax(0,1fr)_20rem]"><EmailView r={r} /><section><Heading>Before it goes</Heading><EmailFacts r={r} /></section></div>
      </div>
      <DecideEmail id={d.id} hash={r.hash} to={d.to_name ?? d.to_email} blockers={r.blockers} editHref={`/email/${d.id}`} next={next} />
    </>
  );
}
