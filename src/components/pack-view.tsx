import { CircleHelp, Minus, UserRound } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import type { Template } from "@/lib/documents";
import { slotFor } from "@/lib/form-map";
import { cx } from "@/lib/format";
import type { Answer, Pack } from "@/server/services/applications";
import { LetterPaper, ResumePaper } from "./paper";
import type { Kit } from "./send-panel";
import { Facts, OutLink } from "./ui";

/** Personal and consent questions stay between the person and the employer's own page. */
export const theirsAlone = (a: Pick<Answer, "field_name" | "label" | "field_type">) => ["sensitive", "consent"].includes(slotFor({ name: a.field_name, label: a.label, type: a.field_type }));
export const optionLabels = (a: Pick<Answer, "answer" | "options">) => (a.answer && a.options.length ? a.answer.split("\n").map((v) => a.options.find((o) => o.value === v)?.label ?? v).join(", ") : a.answer);
export const FROM: Record<Answer["source"], string> = { profile: "From your profile", claims: "From your proof vault", claude: "Drafted by Claude", user: "Written by you", missing: "" };
export const contactLine = (a: Pack["snapshot"]["applicant"]) => [a.email, a.phone, a.location].filter(Boolean).join("  |  ");

const DETAILS = [["Name", "name"], ["Email", "email"], ["Phone", "phone"], ["Place", "location"], ["LinkedIn", "linkedin"], ["GitHub", "github"], ["Portfolio", "portfolio"]] as const;
const detailsOf = (a: Pack["snapshot"]["applicant"]) => DETAILS.flatMap(([label, k]) => (a[k] ? [[label, a[k]] as [string, string]] : []));
/** The same pack as a list to copy from, for a form you fill in yourself. Details their questions already cover aren't repeated. */
export const kitOf = (p: Pack): Kit => ({ resumeId: p.resume?.id ?? null, letterId: p.letter?.id ?? null, formKnown: p.formKnown, details: detailsOf(p.snapshot.applicant).filter(([, v]) => !p.answers.some((x) => x.answer?.trim() === v || (v === p.snapshot.applicant.name && slotFor({ name: x.field_name, label: x.label, type: x.field_type }) === "last_name"))), answers: p.answers.map((x) => ({ label: x.label, value: optionLabels(x), alone: theirsAlone(x) && !x.answer })) });

/** One question as it's shown, whether it's still a draft or already sent. */
interface Shown { id: string; label: string; required: boolean; alone: boolean; value: string | null; from: string }
/** Exactly what the employer would get, or once it's gone, exactly what they got. */
export function PackView({ p, tools = {} }: { p: Pack; tools?: { resume?: ReactNode; letter?: ReactNode; answers?: ReactNode; details?: ReactNode } }) {
  const sent = p.sent, flags = new Map(sent ? [] : p.warnings.map((w) => [w.at ?? "", w.why])), { applicant: a, resume, letter } = sent ?? p.snapshot;
  const answers: Shown[] = sent ? sent.answers.map((x) => ({ id: x.name, label: x.label, required: false, alone: !x.value && theirsAlone({ field_name: x.name, label: x.label, field_type: x.type as Answer["field_type"] }), value: x.shown, from: "" }))
    : p.answers.map((x) => ({ id: x.id, label: x.label, required: x.required, alone: theirsAlone(x), value: optionLabels(x), from: FROM[x.source] }));
  return (
    <div className="@container grid gap-14">
      <div className="grid items-start gap-x-10 gap-y-12 @4xl:grid-cols-12">
        <section aria-labelledby="pack-resume" className="@4xl:col-span-7"><Bar id="pack-resume" title="Resume">{tools.resume}</Bar>{resume ? <ResumePaper content={resume.content} template={resume.template as Template} flags={flags} /> : <Missing>No resume yet.</Missing>}</section>
        <div className="grid gap-12 @4xl:col-span-5 @4xl:mt-24">
          <section aria-labelledby="pack-letter"><Bar id="pack-letter" title="Cover letter">{tools.letter}</Bar>{letter ? <LetterPaper name={a.name} contact={contactLine(a)} paragraphs={letter.paragraphs} flags={flags} /> : <Missing>{sent ? "No cover letter went with this one." : "No cover letter goes with this one."}</Missing>}</section>
          <section aria-labelledby="pack-details"><Bar id="pack-details" title="Your details" /><Facts rows={detailsOf(a)} />{tools.details}</section>
        </div>
      </div>
      <section aria-labelledby="pack-answers"><Bar id="pack-answers" title="Answers to their questions" />{tools.answers ?? <Answers list={answers} formKnown={p.formKnown} />}</section>
      {!sent && resume && <section aria-labelledby="pack-proof"><Bar id="pack-proof" title="Proof and supporting files" /><Proofs list={p.proof} /></section>}
    </div>
  );
}
const Bar = ({ id, title, children }: { id: string; title: string; children?: ReactNode }) => <div className="mb-4 flex flex-wrap items-end justify-between gap-x-5 gap-y-2"><h2 id={id} className="title">{title}</h2>{children}</div>;
const Missing = ({ children }: { children: ReactNode }) => <p className="fold border border-dashed border-line-strong px-6 py-10 text-soft">{children}</p>;

const CHECKED = { supports: "Checked, and it backs this up", reachable: "The link works", unreachable: "The link didn’t open when we checked", unchecked: "" } as const;
/** What stands behind the claims used above. It stays with the person unless they choose to attach or share it. */
function Proofs({ list }: { list: Pack["proof"] }) {
  if (!list.length) return <Missing>Nothing is attached to the claims used here. You can add a link, a certificate or a note in your <Link href="/proof" className="link">proof vault</Link>.</Missing>;
  return (
    <>
      <p className="mb-5 max-w-[68ch] text-soft">This backs up what the resume and letter say. We don’t send it. Keep it ready in case they ask, or attach it yourself where their form allows.</p>
      <ul className="grid gap-x-14 border-b @4xl:grid-cols-2">{list.map((e) => (
        <li key={e.id} className="grid content-start gap-1 border-t py-3.5"><p className="font-semibold [overflow-wrap:anywhere]">{e.type === "file" && e.document_id ? <a href={`/api/documents/${e.document_id}`} className="link">{e.title}</a> : e.url ? <OutLink href={e.url}>{e.title}</OutLink> : e.title}</p>
          <p className="small text-soft">For “{e.claim}”{CHECKED[e.check_status] && `. ${CHECKED[e.check_status]}`}</p>{e.note && <p className="small [overflow-wrap:anywhere]">{e.note}</p>}</li>
      ))}</ul>
    </>
  );
}

function Answers({ list, formKnown }: { list: Shown[]; formKnown: boolean }) {
  if (!list.length) return <Missing>{formKnown ? "They ask nothing beyond your details and resume." : "This employer doesn’t publish its questions. You’ll see them on the form itself."}</Missing>;
  return (
    <dl className="grid gap-x-14 border-b @4xl:grid-cols-2">{list.map((a) => {
      const I = a.alone ? UserRound : a.required ? CircleHelp : Minus;
      return (
        <div key={a.id} className={cx("grid content-start gap-x-6 gap-y-1 border-t py-3.5", (a.value?.length ?? 0) < 90 && a.label.length < 90 ? "sm:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]" : "@4xl:col-span-2")}><dt className="text-soft [overflow-wrap:anywhere]">{a.label}{a.required && <span className="sr-only"> (required)</span>}</dt>
          <dd><span className={cx("whitespace-pre-wrap [overflow-wrap:anywhere]", !a.value && "flex items-center gap-2", !a.value && a.required && !a.alone && "font-semibold text-alarm")}>{a.value ?? <><I size={16} className="shrink-0 text-soft" aria-hidden="true" />{a.alone ? "You answer this on their page" : a.required ? "Still needs your answer" : "Left blank"}</>}</span>{a.value && a.from && <span className="small block text-soft">{a.from}</span>}</dd></div>
      );
    })}</dl>
  );
}
