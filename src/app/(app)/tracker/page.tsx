import { Journey } from "@/components/journey";
import { FindBox } from "@/components/pills";
import { Selection } from "@/components/selection";
import { ButtonLink, Empty, Masthead, Note } from "@/components/ui";
import { counted } from "@/lib/format";
import { inStage, STAGES, type StageId } from "@/lib/stages";
import { requireViewer } from "@/server/auth";
import { word } from "@/server/page";
import { countStatuses, track, type TrackRow } from "@/server/services/applications";
import { Ledger } from "./ledger";

export const metadata = { title: "Applications" };
/** Whatever is furthest along comes first. */
const ORDER: StageId[] = ["offer", "interview", "sent", "sending", "review", "saved", "ended"];

export default async function Tracker({ searchParams }: PageProps<"/tracker">) {
  const v = await requireViewer(), params = await searchParams, q = word(params.q), stage = STAGES.find((s) => s.id === params.stage);
  const [{ rows, more }, by] = await Promise.all([track(v.userId, { q, statuses: stage?.has }), countStatuses(v.userId)]);
  const all = Object.values(by).reduce((n, x) => n + x, 0), n = (id: StageId) => inStage(by, id), answered = n("interview") + n("offer") + (by.rejected ?? 0), sent = n("sent") + answered, going = n("saved") + n("review") + n("sending");
  const groups = ORDER.map((id) => ({ id, rows: rows.filter((a) => (STAGES.find((s) => s.id === id)!.has as readonly TrackRow["status"][]).includes(a.status)) })).filter((g) => g.rows.length);
  const title = sent ? `${counted(sent, "application")} sent, ${answered ? counted(answered, "answer").toLowerCase() : "no answers yet"}.` : going ? `${counted(going, "application")} on the way.` : all ? "Nothing on the go." : "Every application, and where it stands.";
  if (!all) return <><Masthead title={title}>From the first save to the final answer, with everything that happened in between.</Masthead><Empty title="Nothing to track yet." action={<ButtonLink href="/jobs" tone="solid">Find a job to save</ButtonLink>}>A job you save shows up here, and moves along as you prepare it, send it and hear back.</Empty></>;
  return (
    <Selection>
      <Masthead title={title}>Open one for its whole history. We count an application as sent only when it’s been confirmed.</Masthead>
      <div className="glass fold mb-8 px-4 py-5 sm:px-6"><Journey stages={STAGES.map((s) => ({ name: s.name, n: n(s.id), href: stage?.id === s.id ? "/tracker" : `/tracker?${new URLSearchParams({ stage: s.id, ...(q ? { q } : {}) })}` }))} current={stage?.name} /></div>
      <div className="mb-10 flex flex-wrap items-center gap-x-6 gap-y-3"><FindBox value={q} label="Find by job or company" keep={{ stage: stage?.id }} />{(q || stage) && <ButtonLink href="/tracker" tone="quiet" size="sm">Show all {all}</ButtonLink>}</div>
      {groups.length ? <Ledger groups={groups} /> : <Empty title={q ? `Nothing matches “${q}”${stage ? ` under ${stage.name.toLowerCase()}` : ""}.` : `Nothing under ${stage!.name.toLowerCase()} right now.`} action={<ButtonLink href="/tracker">Show everything</ButtonLink>} />}
      {more && <Note className="mt-10">These are your latest 200. Search, or pick a stage above, to find older ones.</Note>}
    </Selection>
  );
}
