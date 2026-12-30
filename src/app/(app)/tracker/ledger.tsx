"use client";
import { PenLine, Trash2 } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { Pick, PickAll, Tray, useSelection, type Picked } from "@/components/selection";
import { APP } from "@/components/status";
import { useAct } from "@/components/toast";
import { When } from "@/components/when";
import { plural } from "@/lib/format";
import { rpc } from "@/lib/rpc";
import { outcomes, STAGES, type StageId } from "@/lib/stages";
import type { AppStatus, TrackRow } from "@/server/services/applications";
import { prepareJobs } from "../jobs/job-actions";
import { Update, type Tracked } from "./update";

const GO: Partial<Record<StageId, [text: string, href: string]>> = { interview: ["Get ready for them", "/interviews"], sending: ["Go and send", "/submit"], review: ["Read and decide", "/approvals"], saved: ["Prepare them", "/generator"] };
const pickOf = (a: TrackRow): Picked => ({ id: a.id, title: a.title, sub: a.company_name, more: { status: a.status, job: a.job_id, sent: a.submitted_at ? "yes" : "" } });
const tracked = (p: Picked): Tracked => ({ id: p.id, title: p.title, company: p.sub ?? "", status: p.more!.status as AppStatus, sent: !!p.more!.sent });

export function Ledger({ groups }: { groups: { id: StageId; rows: TrackRow[] }[] }) {
  return (
    <>
      <div className="grid gap-12">{groups.map((g) => { const s = STAGES.find((x) => x.id === g.id)!, go = GO[g.id]; return (
        <section key={g.id} aria-labelledby={`s-${g.id}`} className="grid gap-x-10 gap-y-3 xl:grid-cols-[14rem_minmax(0,1fr)]">
          <header className="xl:sticky xl:top-36 xl:self-start"><h2 id={`s-${g.id}`} className="display-2">{s.name}</h2><p className="mt-1 text-soft">{plural(g.rows.length, "application")}</p>{go && <Link href={go[1]} className="link mt-1 inline-block">{go[0]}</Link>}</header>
          <div className="glass fold @container">{g.rows.length > 1 && <div className="border-b px-5 py-3.5 sm:px-7"><PickAll items={g.rows.map(pickOf)} noun="all of these" /></div>}<ul className="divide-y px-5 sm:px-7">{g.rows.map((a) => <Row key={a.id} a={a} chip={s.has.length > 1 && a.status !== "saved"} />)}</ul></div>
        </section>
      ); })}</div>
      <Actions />
    </>
  );
}
function Row({ a, chip }: { a: TrackRow; chip: boolean }) {
  return (
    <li className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-3 py-5 @2xl:grid-cols-[auto_minmax(0,1fr)_auto] @2xl:items-center">
      <Pick item={pickOf(a)} className="self-start @2xl:self-center" />
      <div className="min-w-0"><h3 className="title-sm [overflow-wrap:anywhere]"><Link href={`/applications/${a.id}`} className="underline-offset-4 hover:underline">{a.title}</Link></h3><p className="[overflow-wrap:anywhere]">{a.company_name}{a.location && <span className="text-soft">, {a.location}</span>}</p><p className="small mt-1 max-w-prose text-soft [overflow-wrap:anywhere]">{next(a)}</p></div>
      <div className="col-start-2 flex flex-wrap items-center gap-2.5 @2xl:col-start-3 @2xl:justify-end">{chip && <APP.Chip of={a.status} />}<Update items={[tracked(pickOf(a))]} /></div>
    </li>
  );
}
/** Where it stands, and the next thing that matters. */
function next(a: TrackRow): ReactNode {
  switch (a.status) {
    case "saved": return a.prepare_error ?? <>Saved <When at={a.created_at} />. Not started yet</>;
    case "preparing": return "Being put together now";
    case "ready_for_review": return <>Ready <When at={a.updated_at} />, waiting for you to read it</>;
    case "approved": return "You’ve approved it. It hasn’t been sent";
    case "confirmation_pending": return "Sent from their page, but no confirmation seen. Open it to say whether it went through";
    case "application_failed": return "It didn’t go through. Open it to see why";
    case "submitted": return a.replied_at ? <>Someone there replied <When at={a.replied_at} /></> : a.follow_at ? <>Sent <When at={a.submitted_at} />. <Link href="/follow-ups" className="link">Follow up</Link> <When at={a.follow_at} as="short" /></> : <>Sent <When at={a.submitted_at} />, no answer yet</>;
    case "interview": return a.interview_id ? <Link href={`/interviews/${a.interview_id}`} className="link">{a.interview_at ? <>Interview <When at={a.interview_at} as="time" /></> : "Add the date of your interview"}</Link> : a.note;
    default: return a.note ?? <>Since <When at={a.updated_at} as="date" /></>;
  }
}
/** Offers only what makes sense for everything that's picked. */
function Actions() {
  const { act } = useAct(), s = useSelection(), all = s.items.filter((i) => i.more).map(tracked), startable = all.length > 0 && all.every((i) => i.status === "saved" || (i.status === "withdrawn" && !i.sent));
  return (
    <Tray noun="application" actions={[
      ...(startable ? [{ label: "Prepare", icon: <PenLine size={16} />, tone: "solid" as const, max: 20, run: (l: Picked[]) => prepareJobs(act, l.map((x) => x.more!.job!)) }] : []),
      { label: "Delete", icon: <Trash2 size={16} />, tone: "alarm", sensitive: { title: (n) => `Delete ${plural(n, "application")}?`, ask: "Your answers, notes and history for these go for good. Resumes, letters and emails you’ve sent stay.", yes: "Delete them", hold: "Hold to delete" }, run: (l) => act(() => rpc("applications.delete", { ids: l.map((x) => x.id) }), { done: (n) => `${plural(n, "application")} deleted` }) },
    ]}>{all.length > 0 && outcomes(all).length > 0 && <Update items={all} then={s.clear} />}</Tray>
  );
}
