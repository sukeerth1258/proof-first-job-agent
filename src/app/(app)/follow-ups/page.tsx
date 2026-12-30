import Link from "next/link";
import { ButtonLink, Empty, Heading, Masthead } from "@/components/ui";
import { When } from "@/components/when";
import { counted, cx } from "@/lib/format";
import { requireViewer } from "@/server/auth";
import { listFollowUps, type FollowUp } from "@/server/services/email";
import { FollowActions } from "./actions";

export const metadata = { title: "Follow-ups" };
/** Grouped by when they matter, not by status. */
function when(list: FollowUp[]) {
  const soon = Date.now() + 7 * 86_400_000, live = list.filter((f) => ["scheduled", "due", "drafted"].includes(f.status));
  return { now: live.filter((f) => f.status !== "scheduled"), soon: live.filter((f) => f.status === "scheduled" && Date.parse(f.due_at) <= soon), later: live.filter((f) => f.status === "scheduled" && Date.parse(f.due_at) > soon), done: list.filter((f) => ["sent", "cancelled"].includes(f.status)) };
}
export default async function FollowUps() {
  const v = await requireViewer(), list = await listFollowUps(v.userId), g = when(list), next = g.soon[0] ?? g.later[0];
  const title = g.now.length ? `${counted(g.now.length, "person hasn’t", "people haven’t")} replied yet.` : next ? "Nobody to chase today." : list.length ? "Everyone has been followed up." : "One gentle nudge, if they don’t reply.";
  return (
    <>
      <Masthead title={title} actions={!list.length ? <ButtonLink href="/contacts" tone="solid">Find someone to write to</ButtonLink> : null}>{list.length ? "We remind you a week after each email. You decide whether to write, and nothing is sent on its own." : "When you’ve sent an email, we’ll remind you here a week later. One follow-up each is plenty, so that’s all we plan."}</Masthead>
      {list.length > 0 ? <div className="grid max-w-5xl gap-12"><Group title="Now" list={g.now} strong /><Group title="In the next week" list={g.soon} /><Group title="Later" list={g.later} />
        {g.done.length > 0 && <details><summary className="link w-fit">Finished ({g.done.length})</summary><ul className="mt-4 divide-y border-y">{g.done.map((f) => <Row key={f.id} f={f} />)}</ul></details>}</div>
        : <Empty title="No follow-ups yet.">They appear after your first email goes out.</Empty>}
    </>
  );
}
function Group({ title, list, strong }: { title: string; list: FollowUp[]; strong?: boolean }) {
  return list.length ? <section><Heading>{title}</Heading><ul className={cx(strong ? "grid gap-4" : "divide-y border-y")}>{list.map((f) => <Row key={f.id} f={f} strong={strong} />)}</ul></section> : null;
}
function Row({ f, strong }: { f: FollowUp; strong?: boolean }) {
  const late = f.status === "sent" ? <>You followed up. First written <When at={f.sent_at} as="date" /></> : f.status === "cancelled" ? "No reminder set" : <>You wrote <When at={f.sent_at} as="date" />. {strong ? <>Due since <When at={f.due_at} as="date" /></> : <>We’ll remind you <When at={f.due_at} as="date" /></>}</>;
  return (
    <li className={cx("grid gap-x-8 gap-y-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center", strong ? "glass fold p-5 sm:px-7" : "py-5")}>
      <div><h3 className={strong ? "title" : "title-sm"}>{f.to_name ?? f.to_email}</h3><p className="[overflow-wrap:anywhere]">{f.job_title ? <>{f.job_title}{f.company_name && <span className="text-soft"> at {f.company_name}</span>}</> : f.subject}</p><p className="small mt-1 text-soft">{late}</p></div>
      {f.status !== "sent" ? <FollowActions f={f} /> : f.draft_id && <Link href={`/email/${f.draft_id}`} className="link small">Read what you sent</Link>}
    </li>
  );
}
