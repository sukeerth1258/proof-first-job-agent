import { CircleCheck, Hourglass, Puzzle, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { kitOf } from "@/components/pack-view";
import { Queue, type Waiting } from "@/components/queue";
import { SendPanel } from "@/components/send-panel";
import { APP } from "@/components/status";
import { ButtonLink, Empty, Heading, Masthead, Pane } from "@/components/ui";
import { When } from "@/components/when";
import { ReviewAgain, Undo } from "@/components/decide";
import { counted } from "@/lib/format";
import { requireViewer } from "@/server/auth";
import { maybe, uuid } from "@/server/page";
import { getPack, listApplications, type AppStatus } from "@/server/services/applications";
import { extensionStatus } from "@/server/services/submission";

export const metadata = { title: "Submit" };
const ORDER: AppStatus[] = ["confirmation_pending", "approved", "application_failed"];
const LOOK = { confirmation_pending: [<Hourglass key="h" size={18} />, "Waiting for their confirmation"], approved: [<CircleCheck key="c" size={18} />, "Approved, not sent"], application_failed: [<TriangleAlert key="t" size={18} />, "Didn’t go through"] } as const;
export default async function Submit({ searchParams }: PageProps<"/submit">) {
  const v = await requireViewer(), show = uuid((await searchParams).show), [apps, ext, sent] = await Promise.all([listApplications(v.userId, ORDER), extensionStatus(v.userId), listApplications(v.userId, ["submitted"])]);
  const list = [...apps].sort((a, b) => ORDER.indexOf(a.status) - ORDER.indexOf(b.status)), top = list.find((a) => a.id === show) ?? list[0], ready = list.filter((a) => a.status === "approved").length, waiting = list.filter((a) => a.status === "confirmation_pending").length;
  const helper = <Pane><div className="flex items-start gap-3.5"><Puzzle size={22} className="mt-1 shrink-0 text-soft" aria-hidden="true" /><div><p className="title-sm">{ext ? "The browser helper is connected" : "Fill in forms faster"}</p><p className="mt-1 text-soft">{ext ? ext.last_used_at ? <>It last checked in <When at={ext.last_used_at} />. It works on Greenhouse, Lever and Ashby pages.</> : "It hasn’t been used yet. Open one of the forms and its panel appears." : "Our Chrome helper fills in Greenhouse, Lever and Ashby forms with what you approved. You still press their submit button."}</p><Link href="/settings#extension" className="link small mt-3 inline-block">{ext ? "Manage it" : "Set it up"}</Link></div></div></Pane>;
  const recent = sent.length > 0 && <section><Heading as="h3" aside={<Link href="/tracker?stage=sent" className="link small">All of them</Link>}>Sent</Heading><ul className="divide-y border-y">{sent.slice(0, 4).map((a) => <li key={a.id}><Link href={`/applications/${a.id}`} className="group block py-3"><span className="block font-semibold underline-offset-4 group-hover:underline">{a.title}</span><span className="small text-soft">{a.company_name}, <When at={a.submitted_at ?? a.updated_at} /></span></Link></li>)}</ul></section>;
  if (!top) return (
    <>
      <Masthead title={sent.length ? "Everything approved has been sent." : "Nothing approved yet."} actions={<ButtonLink href="/approvals" tone="solid">See what’s waiting for you</ButtonLink>}>Once you’ve approved an application, you send it from here.</Masthead>
      <div className="grid items-start gap-x-14 gap-y-10 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]">{recent || <Empty title="How sending works">We fill in the employer’s own form, or lay out everything for you to copy. An application is marked as sent only when their site confirms it, or when you tell us it went through.</Empty>}{helper}</div>
    </>
  );
  const p = await maybe(() => getPack(v.userId, top.id));
  return (
    <>
      <Masthead title={ready ? `${counted(ready, "approved application")} to send.` : waiting ? `Waiting on ${counted(waiting, "confirmation").toLowerCase()}.` : `${counted(list.length, "application")} didn’t go through.`}>The last step is the employer’s own form. We never say it’s sent until their site confirms it, or you do.</Masthead>
      <div className="grid items-start gap-x-12 gap-y-9 xl:grid-cols-[17rem_minmax(0,1fr)]">
        <div className="grid gap-10 max-xl:contents">
          {list.length > 1 && <Queue label="To send" current={top.id} items={list.map((a): Waiting => ({ id: a.id, href: `/submit?show=${a.id}`, title: a.title, sub: a.company_name, icon: LOOK[a.status as "approved"][0], about: LOOK[a.status as "approved"][1] }))} />}
          <div className="grid gap-10 max-xl:order-last">{recent}{helper}</div>
        </div>
        {p ? <article key={top.id} className="min-w-0"><header className="mb-8"><APP.Chip of={p.app.status} /><h2 className="display-2 mt-3 [overflow-wrap:anywhere]">{p.app.title}</h2><p className="mt-2 text-[1.1rem]">{p.app.company_name}</p>
          <div className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-3">{p.approval && top.status === "approved" && <Undo id={top.id} until={p.approval.effective_at} />}<Link href={`/applications/${top.id}`} className="link">Read what you approved</Link></div></header>
          {p.approval?.current ? <SendPanel id={top.id} company={p.app.company_name} methods={p.methods} paired={!!ext} last={p.submissions[0] ?? null} kit={kitOf(p)} until={p.approval.effective_at} /> : <Empty title="This changed after you approved it." action={<ReviewAgain id={top.id} />}>Look it over and approve it once more, so that what’s sent is what you’ve seen.</Empty>}</article> : <Empty title="This one has just changed." action={<ButtonLink href="/submit">Look again</ButtonLink>} />}
      </div>
    </>
  );
}
