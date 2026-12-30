"use client";
import { CircleAlert, PenLine, SkipForward, Undo2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { plural } from "@/lib/format";
import { rpc } from "@/lib/rpc";
import { ActionBar } from "./action-bar";
import { Popup } from "./dialog";
import { Hold } from "./hold";
import { useSecondsLeft } from "./poll";
import { useAct } from "./toast";
import { Button, ButtonLink } from "./ui";

const undoApproval = (act: ReturnType<typeof useAct>["act"], id: string) => act(() => rpc("applications.undo", { id }), { done: "Approval undone. Nothing was sent" });
/** After an undo the seal starts over. An undo can be quicker than the page, and the seal mustn't go on saying "Approved". */
const fresh = (r: unknown, setRound: (f: (n: number) => number) => void) => { if (r !== undefined) setRound((n) => n + 1); };
/** Approve, edit or skip. Approving sends nothing by itself. */
export function Decide({ id, hash, company, blockers, editHref, next }: { id: string; hash: string; company: string; blockers: string[]; editHref?: string; next?: string }) {
  const router = useRouter(), { act, busy } = useAct(), [round, setRound] = useState(0);
  return (
    <ActionBar status={blockers.length ? <Stopped why={blockers} /> : `Approving locks in exactly what’s on this page. Nothing goes to ${company} until you send it.`}>
      <Hold key={round} label="Hold to approve" ask={`Approve this application to ${company}, exactly as shown?`} yes="Approve it" done="Approved" disabled={blockers.length > 0 || busy}
        onConfirm={() => act(() => rpc("applications.approve", { id, hash }), { stay: !!next, done: (r) => ({ title: "Approved, not sent yet", detail: "Next, send it on the employer’s own form.", action: { label: "Undo", run: () => void undoApproval(act, id).then((r) => fresh(r, setRound)) }, until: r.undoUntil }), then: () => { if (next) { router.push(next); router.refresh(); } else document.getElementById("send")?.scrollIntoView({ block: "center", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }); } })} />
      <div className="flex flex-1 flex-wrap items-center justify-end gap-2">
        {editHref && <ButtonLink href={editHref} size="sm" icon={<PenLine size={16} />}>Edit</ButtonLink>}
        <Skip label="Skip this application" says="We’ll mark it as withdrawn. You can prepare it again later without using another credit." busy={busy} run={() => act(() => rpc("applications.skip", { id }), { done: "Skipped", stay: !!next, then: () => { if (next) { router.push(next); router.refresh(); } } })} />
      </div>
    </ActionBar>
  );
}
function Skip({ label, says, yes = "Skip it", busy, run }: { label: string; says: string; yes?: string; busy: boolean; run: () => Promise<unknown> }) {
  return (
    <Popup label={label} trigger={<><SkipForward size={16} aria-hidden="true" />Skip</>} buttonClassName="inline-flex min-h-9 items-center gap-2 rounded-full px-3.5 text-[0.92rem] font-semibold hover:bg-wash" className="!top-auto bottom-[calc(100%+0.75rem)] !w-72 !origin-bottom !p-5">
      {(close) => <div className="grid gap-3"><p>{says}</p><div className="flex flex-wrap gap-2"><Button size="sm" tone="solid" busy={busy} onClick={() => void run().then(close)}>{yes}</Button><Button size="sm" tone="quiet" onClick={close}>Keep it</Button></div></div>}
    </Popup>
  );
}
/** The same choice for an email. Approving starts the countdown, and then it's sent. */
export function DecideEmail({ id, hash, to, blockers, editHref, next }: { id: string; hash: string; to: string; blockers: string[]; editHref?: string; next?: string }) {
  const router = useRouter(), { act, busy } = useAct(), [round, setRound] = useState(0);
  return (
    <ActionBar status={blockers.length ? <Stopped why={blockers} /> : `It goes to ${to} from your own Gmail. You get a few seconds to undo it.`}>
      <Hold key={round} label="Hold to send" ask={`Send this email to ${to}, exactly as shown?`} yes="Send it" done="On its way" disabled={blockers.length > 0 || busy}
        onConfirm={() => act(() => rpc("email.send", { id, hash }), { stay: !!next, done: (r) => ({ title: `Sending to ${to}`, detail: "It leaves when the time runs out.", action: { label: "Undo", run: () => void act(() => rpc("email.undo", { id }), { done: "Stopped. It wasn’t sent" }).then((r) => fresh(r, setRound)) }, until: r.undoUntil }), then: () => { if (next) { router.push(next); router.refresh(); } } })} />
      <div className="flex flex-1 flex-wrap items-center justify-end gap-2">
        {editHref && <ButtonLink href={editHref} size="sm" icon={<PenLine size={16} />}>Edit</ButtonLink>}
        <Skip label="Skip this email" says="This deletes the draft. You can write to them again whenever you like." yes="Delete the draft" busy={busy} run={() => act(() => rpc("email.delete", { ids: [id] }), { done: "Draft deleted", stay: true, then: () => { router.push(next ?? "/email"); router.refresh(); } })} />
      </div>
    </ActionBar>
  );
}
const Stopped = ({ why }: { why: string[] }) => <span className="inline-flex items-start gap-2 text-ink"><CircleAlert size={18} className="mt-0.5 shrink-0 text-alarm" aria-hidden="true" />{why.join(" ")}</span>;
/** For something approved and then changed: back to review, so what's sent is what was read. */
export function ReviewAgain({ id }: { id: string }) {
  const { act, busy } = useAct();
  return <Button tone="solid" busy={busy} onClick={() => void act(() => rpc("applications.undo", { id }), { done: "Read it through and approve it again" })}>Review it again</Button>;
}
/** Shown while an approval can still be taken back, and after, until it's sent. */
export function Undo({ id, until }: { id: string; until: string }) {
  const { act, busy } = useAct(), left = useSecondsLeft(until);
  return <Button icon={<Undo2 size={17} />} busy={busy} onClick={() => void undoApproval(act, id)}>{left ? <>Undo <span className="tnum">({plural(left, "second")} left)</span></> : "Take back approval"}</Button>;
}
