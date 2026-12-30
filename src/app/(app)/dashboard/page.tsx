import { ArrowRight } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { Deck } from "@/components/deck";
import { Journey } from "@/components/journey";
import { APP } from "@/components/status";
import { ButtonLink, Heading, Masthead, Pane } from "@/components/ui";
import { When } from "@/components/when";
import { counted, cx, plural } from "@/lib/format";
import { inStage, STAGES, type StageId } from "@/lib/stages";
import { requireViewer } from "@/server/auth";
import { dashboard } from "@/server/services/account";

export const metadata = { title: "Today" };
const CREDIT = { application_packs: "Application packs", emails: "Emails", contact_lookups: "Contact lookups", ai_documents: "Documents with Claude" };

export default async function Dashboard() {
  const v = await requireViewer(), d = await dashboard(v.userId), n = (id: StageId) => inStage(d.by, id), approved = d.by.approved ?? 0, waiting = d.by.confirmation_pending ?? 0, failed = d.by.application_failed ?? 0, review = d.apps.filter((a) => a.status === "ready_for_review");
  const fresh = !d.claims_ready && !d.apps.length;
  const [title, lead, action]: [string, ReactNode, ReactNode] = fresh ? ["Start with what you can prove.", "Everything you send is built from things you’ve done and confirmed. A few minutes here makes every application after it quicker.", <ButtonLink key="a" href={d.onboarded ? "/proof" : "/welcome"} tone="solid">Get set up</ButtonLink>]
    : n("review") ? [`${counted(n("review"), "application is", "applications are")} waiting for your decision.`, "Read each one through. Nothing is sent until you approve it.", null]
    : d.followups ? [`${counted(d.followups, "follow-up is", "follow-ups are")} due.`, "It’s been long enough to write again, if you’d like to.", <ButtonLink key="a" href="/follow-ups" tone="solid">See who</ButtonLink>]
    : waiting ? [`${counted(waiting, "application")} may have gone through.`, "We couldn’t see a confirmation. Tell us what their page said, and we’ll keep a true record.", <ButtonLink key="a" href="/submit" tone="solid">Settle it</ButtonLink>]
    : approved ? [`${counted(approved, "approved application")} still to send.`, "You’ve approved it. The last step is the employer’s own form.", <ButtonLink key="a" href="/submit" tone="solid">Go and send</ButtonLink>]
    : d.claims_pending && !d.claims_ready ? [`${counted(d.claims_pending, "thing")} to check in your proof vault.`, "We read these from your files. They aren’t used until you confirm them.", <ButtonLink key="a" href="/proof" tone="solid">Check them</ButtonLink>]
    : n("sent") || n("interview") ? ["Nothing needs you today.", `${counted(n("sent") + n("interview"), "application is", "applications are")} with employers. We’ll tell you when it’s time to follow up.`, <ButtonLink key="a" href="/jobs">Look for more</ButtonLink>]
    : ["Find something worth applying for.", "Your proof is ready. Search live vacancies and see how you match each one.", <ButtonLink key="a" href="/jobs" tone="solid">Find jobs</ButtonLink>];
  const todo = [
    d.claims_pending && [`${plural(d.claims_pending, "thing")} to check in your proof vault`, "/proof"], d.followups && [`${plural(d.followups, "follow-up")} due`, "/follow-ups"], d.drafts && [`${plural(d.drafts, "email")} not sent yet`, "/email"], (approved || failed || waiting) && [[approved && `${approved} to send`, waiting && `${waiting} to confirm`, failed && `${failed} that didn’t go through`].filter(Boolean).join(", "), "/submit"], !d.onboarded && ["Finish setting up your account", "/welcome"],
  ].filter(Boolean) as [string, string][];
  const recent = d.apps.filter((a) => a.status !== "saved").slice(0, 6);
  return (
    <>
      <Masthead title={title} actions={action}>{lead}</Masthead>
      <div className="grid gap-x-10 gap-y-12 lg:grid-cols-[minmax(0,1fr)_minmax(17rem,22rem)] xl:gap-x-16">
        <div className="grid content-start gap-12">
          {review.length > 0 && <Deck apps={review} />}
          {fresh ? <FirstSteps /> : <section aria-labelledby="journey"><h2 id="journey" className="sr-only">Where your applications are</h2><Journey stages={STAGES.filter((s) => s.id !== "ended").map((s) => ({ name: s.name, n: n(s.id), href: s.act }))} /></section>}
          {recent.length > 0 && (
            <section><Heading aside={<Link href="/tracker" className="link small">All applications</Link>}>Latest changes</Heading>
              <ul className="divide-y border-y">{recent.map((a) => <li key={a.id}><Link href={`/applications/${a.id}`} className="group flex flex-wrap items-center gap-x-5 gap-y-1.5 py-4"><span className="min-w-0 flex-1 basis-56"><span className="title-sm block underline-offset-4 group-hover:underline">{a.title}</span><span className="small text-soft">{a.company_name}</span></span><APP.Chip of={a.status} /><When at={a.updated_at} className="small w-24 text-right text-soft max-sm:w-auto" /></Link></li>)}</ul></section>
          )}
        </div>
        <aside className="grid content-start gap-6 lg:-mt-24">
          {d.next_interview && <Pane level="glass-strong"><p className="text-soft">Your next interview</p><p className="title mt-1">{d.next_interview.company}</p><p>{d.next_interview.title}</p><p className="mt-3 font-semibold"><When at={d.next_interview.at} as="time" /></p><Link href={`/interviews/${d.next_interview.id}`} className="link mt-3 inline-block">Prepare for it</Link></Pane>}
          <Pane className={cx(!d.next_interview && "lg:mt-10")}>
            {todo.length > 0 && <><Heading as="h3" className="!mb-1.5">When you have a minute</Heading><ul className="mb-7 divide-y">{todo.map(([t, h]) => <li key={h}><Link href={h} className="group flex items-center justify-between gap-3 py-3"><span className="underline-offset-4 group-hover:underline">{t}</span><ArrowRight size={17} className="shrink-0 text-soft transition-transform group-hover:translate-x-1" aria-hidden="true" /></Link></li>)}</ul></>}
            <Heading as="h3" aside={<Link href="/billing" className="link small">Your plan</Link>} className="!mb-3">Left this month</Heading>
            <ul className="grid gap-3">{d.credits.map((c) => <li key={c.bucket}><span className="flex justify-between gap-3"><span>{CREDIT[c.bucket]}</span><span className="tnum"><span className="font-semibold">{c.remaining}</span><span className="text-soft"> of {c.allowance}</span></span></span><span aria-hidden="true" className="mt-1.5 block h-1 overflow-hidden rounded-full bg-wash"><span className="block h-full rounded-full bg-accent" style={{ width: `${c.allowance ? Math.min(100, (c.remaining / c.allowance) * 100) : 0}%` }} /></span></li>)}</ul>
          </Pane>
        </aside>
      </div>
    </>
  );
}
function FirstSteps() {
  const steps = [["Add what you’ve done", "Upload a resume, bring in GitHub or LinkedIn, or type it. Then confirm what’s true.", "/proof"], ["Say what you’re after", "Roles, places, pay and how you like to work. This decides what counts as a match.", "/profile#looking"], ["Search live vacancies", "See which are genuine, how you match, and why.", "/jobs"]];
  return <ol className="grid border-t">{steps.map(([t, d, h], i) => <li key={h} className="border-b"><Link href={h!} className="group grid grid-cols-[3.5rem_1fr] items-baseline gap-4 py-6"><span className="tnum font-display text-[2.6rem] leading-none text-soft">{i + 1}</span><span><span className="title block underline-offset-4 group-hover:underline">{t}</span><span className="text-soft">{d}</span></span></Link></li>)}</ol>;
}
