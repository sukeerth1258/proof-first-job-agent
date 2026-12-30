import { requireViewer } from "@/server/auth";
import { load, maybe } from "@/server/page";
import { usableClaims } from "@/server/services/profile";
import { getResume, jobBrief, listVersions } from "@/server/services/studio";
import { ResumeEditor } from "./editor";

export const metadata = { title: "Resume" };
export default async function ResumePage({ params }: PageProps<"/resumes/[id]">) {
  const v = await requireViewer(), { id } = await params, resume = await load(id, () => getResume(v.userId, id));
  const [claims, versions, job] = await Promise.all([usableClaims(v.userId), listVersions(v.userId, id), resume.job_id ? maybe(() => jobBrief(resume.job_id!)) : null]);
  return <ResumeEditor key={id} resume={resume} claims={claims} versions={versions} job={job && { title: job.title, description: job.description, company: job.company_name }} />;
}
