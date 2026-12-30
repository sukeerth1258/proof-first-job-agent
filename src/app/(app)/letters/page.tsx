import { countryName } from "@/lib/places";
import { LetterPaper, Peek } from "@/components/paper";
import { Selection } from "@/components/selection";
import { Shelf } from "@/components/shelf";
import { ButtonLink, Empty, Masthead } from "@/components/ui";
import { counted, plural } from "@/lib/format";
import { requireViewer } from "@/server/auth";
import { isConfigured } from "@/server/env";
import { listJobs } from "@/server/services/jobs";
import { getProfile } from "@/server/services/profile";
import { listLetters } from "@/server/services/studio";
import { NewLetter } from "./new-letter";

export const metadata = { title: "Cover letters" };
export default async function Letters() {
  const v = await requireViewer(), [list, { profile: p }, mine] = await Promise.all([listLetters(v.userId), getProfile(v.userId), listJobs(v.userId, { mine: true })]), last = list[0];
  return (
    <Selection>
      <Masthead title={list.length > 1 ? `${counted(list.length, "letter")}, each for one job.` : "One letter for one job."} actions={<NewLetter jobs={mine.jobs.map((j) => ({ id: j.id, title: `${j.title}, ${j.company_name}` }))} claude={isConfigured("anthropic")} />}>
        Short, specific, and nothing in it you’d have to explain away in an interview.
      </Masthead>
      {last ? (
        <div className="grid items-start gap-x-14 gap-y-10 lg:grid-cols-[minmax(0,6fr)_minmax(0,5fr)]">
          <section aria-label="Your letters" className="max-lg:order-2"><Shelf kind="letter" items={list.map((l) => ({ id: l.id, title: l.title, job: l.job_title, company: l.company_name, about: `${plural(l.paragraphs.reduce((n, x) => n + x.text.split(/\s+/).filter(Boolean).length, 0), "word")}, ${l.generator === "claude" ? "first written with Claude" : "written by you"}`, at: l.updated_at }))} /></section>
          <Peek href={`/letters/${last.id}`} title={last.title} className="lg:max-h-[38rem]"><LetterPaper name={p.full_name} contact={[p.contact_email, p.phone, [p.city, countryName(p.country)].filter(Boolean).join(", ")].filter(Boolean).join("  |  ")} paragraphs={last.paragraphs} /></Peek>
        </div>
      ) : <Empty title={mine.total ? "Nothing written yet." : "Save a job first."} action={mine.total ? null : <ButtonLink href="/jobs" tone="solid">Find a job</ButtonLink>}>{mine.total ? "Pick one of your jobs and we’ll set the letter out for you." : "Each letter answers one advert, so it starts from a job you’ve saved."}</Empty>}
    </Selection>
  );
}
