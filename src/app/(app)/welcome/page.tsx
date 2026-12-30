import { Poll } from "@/components/poll";
import { Pane } from "@/components/ui";
import { requireViewer } from "@/server/auth";
import { isConfigured } from "@/server/env";
import { listDocuments } from "@/server/services/documents";
import { getProfile } from "@/server/services/profile";
import { listClaims } from "@/server/services/proof";
import { Step, StepList } from "./steps";

export const metadata = { title: "Get set up" };
const SAY = [
  ["First, who’s applying?", "This goes at the top of your resumes and into application forms."],
  ["What have you already done?", "Bring in a resume, LinkedIn or GitHub. Nothing is used until you’ve said it’s true."],
  ["What are you looking for?", "This decides which jobs count as a good match. You can change it whenever you like."],
] as const;
export default async function Welcome({ searchParams }: PageProps<"/welcome">) {
  const v = await requireViewer(), raw = Number((await searchParams).step), at = raw === 2 || raw === 3 ? raw : 1;
  const [{ profile, preferences }, claims, docs] = await Promise.all([getProfile(v.userId), listClaims(v.userId), listDocuments(v.userId)]);
  const [title, lead] = SAY[at - 1]!;
  return (
    <div className="grid items-start gap-x-16 gap-y-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)]">
      {docs.some((d) => d.extraction_status === "queued" || d.extraction_status === "running") && <Poll />}
      <header className="grid gap-6 lg:sticky lg:top-36"><StepList at={at} /><h1 className="display-2">{title}</h1><p className="max-w-[40ch] text-[1.08rem] text-soft">{lead}</p></header>
      <Pane level="glass-strong"><Step key={at} at={at} profile={profile} preferences={preferences} claude={isConfigured("anthropic")} toCheck={claims.filter((c) => c.status === "unverified").length} ready={claims.filter((c) => c.status === "user_confirmed" || c.status === "verified").length} /></Pane>
    </div>
  );
}
