import type { AppStatus } from "@/server/services/applications";

/** The stages an application goes through, counted the same way on every page. Only confirmed ones are "with employers". */
export const STAGES = [
  { id: "saved", name: "Saved", has: ["saved", "preparing"], act: "/generator" },
  { id: "review", name: "To review", has: ["ready_for_review"], act: "/approvals" },
  { id: "sending", name: "Sending", has: ["approved", "confirmation_pending", "application_failed"], act: "/submit" },
  { id: "sent", name: "With employers", has: ["submitted"], act: "/tracker?stage=sent" },
  { id: "interview", name: "Interviews", has: ["interview"], act: "/interviews" },
  { id: "offer", name: "Offers", has: ["offer"], act: "/tracker?stage=offer" },
  { id: "ended", name: "Ended", has: ["rejected", "withdrawn"], act: "/tracker?stage=ended" },
] as const satisfies { id: string; name: string; has: readonly AppStatus[]; act: string }[];
export type StageId = (typeof STAGES)[number]["id"];
export type Counts = Partial<Record<AppStatus, number>>;
export const inStage = (counts: Counts, id: StageId) => STAGES.find((s) => s.id === id)!.has.reduce((n, s) => n + (counts[s] ?? 0), 0);

export interface Outcome { to: "interview" | "offer" | "rejected" | "withdrawn" | "saved"; label: string }
const SAY = { interview: "They want to interview me", offer: "They made an offer", rejected: "They said no", withdrawn: "I’ve pulled out", saved: "I’d like it back" } as const;
const is = (to: Outcome["to"], label: string = SAY[to]): Outcome => ({ to, label });
const NEXT: Record<AppStatus, Outcome[]> = {
  saved: [is("withdrawn", "I’m not applying"), is("interview", "They’ve already invited me")], preparing: [], ready_for_review: [is("withdrawn", "I’m not applying")],
  approved: [is("withdrawn", "I’m not applying after all")], application_failed: [is("withdrawn", "I’m leaving this one")], confirmation_pending: [is("withdrawn")],
  submitted: [is("interview"), is("offer"), is("rejected"), is("withdrawn")], interview: [is("offer"), is("rejected"), is("withdrawn")],
  offer: [is("rejected", "It fell through"), is("withdrawn", "I turned it down")], rejected: [is("interview", "They changed their mind")], withdrawn: [is("saved")],
};
/** What a person can report next. For several at once, only what makes sense for all of them. */
export function outcomes(list: { status: AppStatus; sent: boolean }[]): Outcome[] {
  // One that has gone to an employer can't go back to being merely saved.
  const each = list.map((a) => (a.status === "withdrawn" && a.sent ? [is("interview", "They’ve invited me after all")] : NEXT[a.status])), [first = [], ...rest] = each;
  return first.filter((o) => rest.every((l) => l.some((x) => x.to === o.to))).map((o) => (rest.some((l) => l.find((x) => x.to === o.to)!.label !== o.label) ? is(o.to) : o));
}
