import { CircleHelp } from "lucide-react";
import Link from "next/link";
import { Arrived } from "@/components/arrived";
import { GmailState } from "@/components/gmail";
import { Selection } from "@/components/selection";
import { ButtonLink, Empty, Heading, Masthead, Pane } from "@/components/ui";
import { When } from "@/components/when";
import { counted } from "@/lib/format";
import { requireViewer } from "@/server/auth";
import { word } from "@/server/page";
import { gmailStatus, listDrafts, listFollowUps, listSent } from "@/server/services/email";
import { getProfile } from "@/server/services/profile";
import { Drafts, SentList } from "./lists";

export const metadata = { title: "Email" };
const lately = (at: string | null) => !!at && Date.now() - Date.parse(at) < 86_400_000;
export default async function Email({ searchParams }: PageProps<"/email">) {
  const v = await requireViewer(), [g, drafts, sent, follow, { preferences }] = await Promise.all([gmailStatus(v.userId), listDrafts(v.userId), listSent(v.userId), listFollowUps(v.userId), getProfile(v.userId)]);
  const unsure = drafts.filter((d) => d.status === "unknown"), rest = drafts.filter((d) => d.status !== "unknown"), gone = sent.filter((s) => s.status === "sent"), replied = gone.filter((s) => s.replied_at).length, due = follow.filter((f) => f.status === "due"), next = follow.find((f) => f.status === "scheduled");
  const title = unsure.length ? `${counted(unsure.length, "email")} may not have gone out.` : rest.length ? `${counted(rest.length, "draft")} waiting for you.` : gone.length ? `${counted(gone.length, "email")} sent${replied ? `, ${counted(replied, "reply", "replies").toLowerCase()}` : ""}.` : "Write to a person, not a portal.";
  return (
    <Selection>
      <Arrived code={word((await searchParams).gmail, 20)} say={{ connected: "Gmail is connected" }} />
      <Masthead title={title} actions={<ButtonLink href="/contacts" tone="solid">Find someone to write to</ButtonLink>}>Each email goes to one person, about one job, from your own address. You read it before it leaves.</Masthead>
      <div className="grid items-start gap-x-14 gap-y-12 lg:grid-cols-[minmax(0,1fr)_minmax(18rem,22rem)]">
        <div className="grid min-w-0 gap-12">
          {unsure.length > 0 && <section><Heading>Look in your Sent folder</Heading><ul className="grid gap-3">{unsure.map((d) => <li key={d.id} className="glass fold flex items-start gap-3.5 p-5 sm:px-7"><CircleHelp size={20} className="mt-1 shrink-0 text-gold-ink" aria-hidden="true" /><div><p><span className="font-semibold">{d.to_name ?? d.to_email}</span>, {d.subject}</p><p className="mt-1 text-soft">Gmail didn’t tell us whether it took this one. We won’t send it again until you’ve checked.</p><Link href={`/email/${d.id}`} className="link mt-2 inline-block">Tell us what you find</Link></div></li>)}</ul></section>}
          {rest.length > 0 && <section><Heading>Drafts</Heading><Drafts list={rest} /></section>}
          {sent.length > 0 && <section><Heading>Sent</Heading><SentList list={sent.filter((s) => s.status !== "unknown")} /></section>}
          {!drafts.length && !sent.length && <Empty title="No emails yet." action={<ButtonLink href="/companies">Pick a company</ButtonLink>}>Choose someone from your contacts and press “Write to them”. You’ll get a short draft about the job, with something from your proof vault in it.</Empty>}
        </div>
        <aside className="grid gap-6 lg:-mt-16"><Pane level="glass-strong"><GmailState g={g} back="/email" sentToday={sent.filter((s) => s.status !== "failed" && lately(s.created_at)).length} limit={preferences.daily_email_limit} /></Pane>
          {(due.length > 0 || next) && <Pane><p className="title-sm">{due.length ? `${counted(due.length, "follow-up")} due` : "Your next follow-up"}</p><p className="mt-1 text-soft">{due.length ? `Starting with ${due[0]!.to_name ?? due[0]!.to_email}.` : <>{next!.to_name ?? next!.to_email}, <When at={next!.due_at} as="date" /></>}</p><Link href="/follow-ups" className="link small mt-3 inline-block">See them all</Link></Pane>}</aside>
      </div>
    </Selection>
  );
}
