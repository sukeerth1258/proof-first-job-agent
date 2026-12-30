import { CalendarPlus } from "lucide-react";
import Link from "next/link";
import { buttonClass, ButtonLink, Empty, Heading, Masthead, OutLink, Pane } from "@/components/ui";
import { When } from "@/components/when";
import { counted, plural } from "@/lib/format";
import { requireViewer } from "@/server/auth";
import { listApplications } from "@/server/services/applications";
import { listInterviews, type Interview } from "@/server/services/interviews";
import { AddInterview } from "./add";

export const metadata = { title: "Interviews" };
function sort(list: Interview[]) {
  const now = Date.now(), open = list.filter((i) => i.status === "scheduled" || i.status === "preparing"), over = (i: Interview) => !!i.scheduled_at && Date.parse(i.scheduled_at) + i.duration_minutes * 60_000 < now;
  return { ahead: open.filter((i) => i.scheduled_at && !over(i)), undated: open.filter((i) => !i.scheduled_at), happened: open.filter(over), past: list.filter((i) => i.status === "completed" || i.status === "cancelled") };
}
export default async function Interviews() {
  const v = await requireViewer(), [list, apps] = await Promise.all([listInterviews(v.userId), listApplications(v.userId, ["interview", "submitted", "confirmation_pending", "offer"])]);
  const { ahead: [next, ...later], undated, happened, past } = sort(list), has = new Set(list.map((i) => i.application_id));
  const add = <AddInterview solid={!list.length} choices={apps.map((a) => ({ id: a.id, title: a.title, company: a.company_name, another: has.has(a.id) }))} />;
  const title = next ? `Next, ${next.company_name}.` : undated.length ? `${counted(undated.length, "interview needs", "interviews need")} a date.` : happened.length ? "How did it go?" : past.length ? "No interviews coming up." : "Be ready when they call.";
  return (
    <>
      <Masthead title={title} actions={add}>Likely questions from the advert, answers drawn from work you’ve really done, and room to practise.</Masthead>
      {!list.length ? <Empty title="No interviews yet.">When an employer invites you, add it here or mark the application as an interview.</Empty> : (
        <div className="grid items-start gap-x-14 gap-y-12 lg:grid-cols-12">
          {next && <Pane level="deep" className="grid gap-6 lg:col-span-7 lg:p-10"><div><p className="display-2"><When at={next.scheduled_at} as="time" /></p><p className="mt-3 text-[1.1rem]">{next.title}</p><p className="text-soft">{next.company_name}, {plural(next.duration_minutes, "minute")}</p>{next.location && <p className="mt-2 [overflow-wrap:anywhere]"><OutLink href={next.location}>{next.location}</OutLink></p>}</div>
            <div className="flex flex-wrap gap-2.5"><ButtonLink href={`/interviews/${next.id}`} tone="solid">{next.prep ? "Practise for it" : "Get ready"}</ButtonLink><a href={`/api/export/interview/${next.id}`} className={buttonClass({ tone: "quiet" })}><CalendarPlus size={17} aria-hidden="true" />Add to calendar</a></div></Pane>}
          <div className={next ? "grid gap-10 lg:col-span-5" : "grid gap-10 lg:col-span-8"}><Group title="Tell us how it went" list={happened} /><Group title="Needs a date" list={undated} /><Group title="After that" list={later} /><Group title="Past" list={past} /></div>
        </div>
      )}
    </>
  );
}
function Group({ title, list }: { title: string; list: Interview[] }) {
  return list.length ? <Pane><Heading>{title}</Heading><ul className="divide-y">{list.map((i) => (
    <li key={i.id}><Link href={`/interviews/${i.id}`} className="group block py-3.5"><span className="title-sm block underline-offset-4 [overflow-wrap:anywhere] group-hover:underline">{i.title}</span><span>{i.company_name}</span><span className="small block text-soft">{i.status === "cancelled" ? "Cancelled" : i.scheduled_at ? <When at={i.scheduled_at} as="time" /> : "No date yet"}</span></Link></li>
  ))}</ul></Pane> : null;
}
