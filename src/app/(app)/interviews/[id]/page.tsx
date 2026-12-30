import { CalendarPlus } from "lucide-react";
import Link from "next/link";
import { buttonClass, Facts, Heading, Masthead, OutLink, Pane } from "@/components/ui";
import { When } from "@/components/when";
import { plural } from "@/lib/format";
import { requireViewer } from "@/server/auth";
import { isConfigured } from "@/server/env";
import { load } from "@/server/page";
import { getInterview } from "@/server/services/interviews";
import { usableClaims } from "@/server/services/profile";
import { WhatHappened } from "../../applications/[id]/tools";
import { Notes, Prepare, Schedule } from "./details";
import { AnswerView, Practice } from "./practice";

export const metadata = { title: "Interview" };
const KIND = { technical: "About the work", role: "About the role", project: "About what you’ve done", behavioural: "How you work", ask_them: "Worth asking them" } as const;
const STATE = { preparing: "No date yet", scheduled: "Coming up", completed: "It’s happened", cancelled: "Cancelled" };
const isOver = (at: string | null, minutes: number) => !!at && Date.parse(at) + minutes * 60_000 < Date.now();

export default async function InterviewPage({ params }: PageProps<"/interviews/[id]">) {
  const v = await requireViewer(), { id } = await params, [{ interview: i, answers }, claims] = await Promise.all([load(id, () => getInterview(v.userId, id)), usableClaims(v.userId)]);
  const claude = isConfigured("anthropic"), prep = i.prep, names = Object.fromEntries(claims.map((c) => [c.id, c.title])), ask = prep?.questions.filter((q) => q.kind === "ask_them") ?? [], mine = prep?.questions.filter((q) => q.kind !== "ask_them") ?? [], over = i.status === "scheduled" && isOver(i.scheduled_at, i.duration_minutes);
  return (
    <>
      <Masthead title={i.title}>{i.company_id ? <Link href={`/companies/${i.company_id}`} className="link">{i.company_name}</Link> : i.company_name}<span className="mt-1.5 flex flex-wrap gap-x-5 gap-y-1"><Link href={`/jobs/${i.job_id}`} className="link">The advert</Link><Link href={`/applications/${i.application_id}`} className="link">What you sent them</Link></span></Masthead>
      <div className="grid items-start gap-x-14 gap-y-12 lg:grid-cols-12">
        <div className="grid min-w-0 gap-12 lg:col-span-8">
          {mine.length ? <Practice key={mine.map((q) => q.question).join()} id={id} questions={mine} answered={[...new Set(answers.map((a) => a.question))]} names={names} claude={claude} />
            : <Pane level="glass-strong" className="grid gap-4"><Heading className="!mb-0">Nothing prepared yet</Heading><p className="max-w-prose text-soft">We’ll put together likely questions from the advert, point to your own work for each answer, and show where the job asks for something you haven’t done.</p><Prepare id={id} claude={claude} /></Pane>}
          {prep && <section><Heading aside={<Prepare id={id} claude={claude} again />}>Every question</Heading><p className="small -mt-2 mb-6 text-soft">{prep.generator === "claude" ? "Written by Claude from the advert and your confirmed work." : "From our question bank, matched to the kind of job and your confirmed work."}</p>
            <div className="grid gap-8">{(["project", "technical", "role", "behavioural", "ask_them"] as const).map((k) => { const list = k === "ask_them" ? ask : mine.filter((q) => q.kind === k); return list.length > 0 && <div key={k}><h3 className="title-sm mb-1">{KIND[k]}</h3><ul className="divide-y border-y">{list.map((q) => <li key={q.question} className="py-4"><p className="font-semibold">{q.question}</p><p className="mt-1 text-soft">{q.hint}</p></li>)}</ul></div>; })}</div></section>}
          {answers.length > 0 && <section><Heading>{plural(answers.length, "practice answer")}</Heading><ul className="divide-y border-y">{answers.map((a) => <li key={a.id} className="py-5"><details><summary className="font-semibold underline-offset-4 hover:underline">{a.question}<span className="small block font-normal text-soft"><When at={a.created_at} />{a.feedback ? ", with feedback" : ""}</span></summary><div className="mt-3 grid gap-4"><p className="max-w-prose whitespace-pre-wrap [overflow-wrap:anywhere]">{a.answer}</p>{a.feedback && <AnswerView f={a.feedback} />}</div></details></li>)}</ul></section>}
        </div>
        <Pane level="glass-strong" className="grid gap-9 max-lg:order-first lg:col-span-4 lg:-mt-28">
          <section><p className="title">{i.scheduled_at ? <When at={i.scheduled_at} as="time" /> : "No date yet"}</p><Facts className="mt-3" rows={[["Status", over ? "Time’s passed" : STATE[i.status]], ["Length", i.scheduled_at && plural(i.duration_minutes, "minute")], ["Where", i.location && <OutLink href={i.location}>{i.location}</OutLink>]]} />
            <div className="mt-5 flex flex-wrap gap-2"><Schedule i={i} />{i.scheduled_at && i.status === "scheduled" && !over && <a href={`/api/export/interview/${id}`} className={buttonClass({ tone: "quiet", size: "sm" })}><CalendarPlus size={16} aria-hidden="true" />Add to calendar</a>}</div></section>
          {(over || i.status === "completed") && <section className="border-t pt-6"><WhatHappened id={i.application_id} status={i.app_status} /></section>}
          <Notes i={i} />
          {!!prep?.gaps.length && <section><Heading as="h3" className="!mb-2">They ask, you haven’t shown</Heading><p>{prep.gaps.join(", ")}</p><p className="small mt-1.5 text-soft">Say so plainly if it comes up, then tell them what’s closest and how you’d learn it.</p></section>}
          {!!prep?.companyNotes.length && <section><Heading as="h3" className="!mb-2">About the company</Heading><ul className="grid gap-2">{prep.companyNotes.map((n) => <li key={n.text}>{n.text}{n.url && <> <OutLink href={n.url} className="small">Source</OutLink></>}</li>)}</ul></section>}
        </Pane>
      </div>
    </>
  );
}
