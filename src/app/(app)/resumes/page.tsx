import { ResumePaper, Peek } from "@/components/paper";
import { Selection } from "@/components/selection";
import { Shelf } from "@/components/shelf";
import { ButtonLink, Empty, Masthead } from "@/components/ui";
import { RESUME_LOOK } from "@/lib/documents";
import { counted } from "@/lib/format";
import { requireViewer } from "@/server/auth";
import { isConfigured } from "@/server/env";
import { listJobs } from "@/server/services/jobs";
import { usableClaims } from "@/server/services/profile";
import { listResumes } from "@/server/services/studio";
import { NewResume } from "./new-resume";

export const metadata = { title: "Resumes" };
const BY = { claude: "worded with Claude", assembled: "in your own words", manual: "edited by you" };
export default async function Resumes() {
  const v = await requireViewer(), [list, claims, mine] = await Promise.all([listResumes(v.userId), usableClaims(v.userId), listJobs(v.userId, { mine: true })]), last = list[0];
  return (
    <Selection>
      <Masthead title={last ? `${counted(list.length, "resume")}, made from what you can prove.` : "A resume made only of things you can prove."} actions={<NewResume jobs={mine.jobs.map((j) => ({ id: j.id, title: `${j.title}, ${j.company_name}` }))} claude={isConfigured("anthropic")} ready={claims.length > 0} />}>
        One column, real text and ordinary headings, so the software employers use can read it.
      </Masthead>
      {last ? (
        <div className="grid items-start gap-x-14 gap-y-10 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
          <Peek href={`/resumes/${last.id}`} title={last.title} className="lg:max-h-[40rem]"><ResumePaper content={last.content} template={last.template} /></Peek>
          <section aria-label="Your resumes"><Shelf kind="resume" items={list.map((r) => ({ id: r.id, title: r.title, job: r.job_title, company: r.company_name, about: `${RESUME_LOOK[r.template].name}, version ${r.version}, ${BY[r.generator]}`, at: r.updated_at }))} /></section>
        </div>
      ) : <Empty title={claims.length ? "Nothing here yet." : "Start with your proof vault."} action={claims.length ? null : <ButtonLink href="/proof" tone="solid">Add what you’ve done</ButtonLink>}>{claims.length ? `You’ve confirmed ${claims.length} things we can build one from.` : "Add your jobs, projects, education and skills once. Every resume is then built from them."}</Empty>}
    </Selection>
  );
}
