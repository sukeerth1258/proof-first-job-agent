import { DocList } from "@/components/doc-list";
import { Importer } from "@/components/importer";
import { Poll } from "@/components/poll";
import { Selection } from "@/components/selection";
import { Heading, Masthead, Pane } from "@/components/ui";
import { counted, cx } from "@/lib/format";
import { requireViewer } from "@/server/auth";
import { isConfigured } from "@/server/env";
import { listDocuments } from "@/server/services/documents";
import { getProfile } from "@/server/services/profile";
import { listClaims } from "@/server/services/proof";
import { Claims } from "./claims";

export const metadata = { title: "Proof vault" };
export default async function ProofPage() {
  const v = await requireViewer(), [claims, docs, { profile }] = await Promise.all([listClaims(v.userId), listDocuments(v.userId), getProfile(v.userId)]);
  const pending = claims.filter((c) => c.status === "unverified" || c.status === "needs_evidence").length, ready = claims.filter((c) => c.status === "verified" || c.status === "user_confirmed").length, verified = claims.filter((c) => c.status === "verified").length;
  const reading = docs.some((d) => d.extraction_status === "queued" || d.extraction_status === "running") || claims.some((c) => c.evidence.some((e) => e.check_status === "unchecked" && (e.type === "url" || e.type === "github_repo")));
  return (
    <Selection>
      {reading && <Poll />}
      <Masthead title={pending ? `${counted(pending, "thing")} to check.` : ready ? `${counted(ready, "thing")} you can stand behind.` : "What have you done?"}>
        {pending ? "We read these from your files. Nothing here is used until you say it’s true." : ready ? <>Resumes, letters and emails are written only from these. {verified ? `${counted(verified, "is", "are")} verified by us from the evidence.` : "Add a link as evidence and we’ll check it."}</> : "Bring in a resume, or add things one at a time. Resumes and letters use only what’s in here."}
      </Masthead>
      <div className="grid items-start gap-x-14 gap-y-12 lg:grid-cols-[minmax(0,1fr)_minmax(18rem,24rem)]">
        <Claims claims={claims} docs={docs} />
        <aside className={cx("grid gap-8 lg:-mt-20", !claims.length && "max-lg:order-first")}><Pane level="glass-strong"><Heading>Bring things in</Heading><Importer github={profile.github_url} claude={isConfigured("anthropic")} /></Pane><Pane className="max-lg:hidden"><Heading>Your files</Heading><DocList docs={docs} /></Pane></aside>
        <Pane className="lg:hidden"><Heading>Your files</Heading><DocList docs={docs} /></Pane>
      </div>
    </Selection>
  );
}
