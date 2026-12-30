import { countryName } from "@/lib/places";
import { requireViewer } from "@/server/auth";
import { load, maybe } from "@/server/page";
import { getProfile, usableClaims } from "@/server/services/profile";
import { getLetter, jobBrief } from "@/server/services/studio";
import { LetterEditor } from "./editor";

export const metadata = { title: "Cover letter" };
export default async function LetterPage({ params }: PageProps<"/letters/[id]">) {
  const v = await requireViewer(), { id } = await params, letter = await load(id, () => getLetter(v.userId, id));
  const [claims, { profile: p }, job] = await Promise.all([usableClaims(v.userId), getProfile(v.userId), letter.job_id ? maybe(() => jobBrief(letter.job_id!)) : null]);
  return <LetterEditor key={id} letter={letter} claims={claims} job={job && { title: job.title, company: job.company_name, context: [job.title, job.company_name, job.description].join("\n") }} name={p.full_name} contact={[p.contact_email, p.phone, [p.city, countryName(p.country)].filter(Boolean).join(", ")].filter(Boolean).join("  |  ")} />;
}
