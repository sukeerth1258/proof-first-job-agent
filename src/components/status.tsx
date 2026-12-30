import { Ban, Check, CircleHelp, CircleSlash, Clock, Hourglass, PenLine, Send, ShieldAlert, ShieldCheck, Stamp, X, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { cx } from "@/lib/format";

type Weight = "solid" | "line" | "dashed" | "gold" | "alarm" | "faded";
const LOOK: Record<Weight, string> = {
  solid: "bg-accent text-on-accent", line: "border border-current text-ink", dashed: "border border-dashed border-line-strong text-soft",
  gold: "border border-gold text-gold-ink", alarm: "border border-current text-alarm", faded: "bg-wash text-soft",
};
type Entry = [label: string, icon: LucideIcon, look: Weight, meaning?: string];
/** Every status has its own words and icon. Colour only backs them up. */
const make = <K extends string>(map: Record<K, Entry>) => ({
  map,
  Chip({ of, className, title }: { of: K; className?: string; title?: string }) {
    const [label, Icon, look, meaning] = map[of];
    return <span title={title ?? meaning} className={cx("small inline-flex shrink-0 font-sans items-center gap-1.5 rounded-full px-2.5 py-0.5 font-semibold whitespace-nowrap", LOOK[look], className)}><Icon size={14} strokeWidth={2.4} aria-hidden="true" />{label}</span>;
  },
});
export const JOB = make({
  verified: ["Verified", ShieldCheck, "solid", "On the employer's own board, and still open"], likely_genuine: ["Likely genuine", Check, "line", "The signs are good, but it isn't confirmed by the employer's own board"], needs_review: ["Needs review", CircleHelp, "gold", "Some things don't add up yet"],
  expired: ["Expired", Clock, "faded", "Past its closing date, or too old to trust"], closed: ["Closed", CircleSlash, "faded", "The employer has taken it down"], suspicious: ["Suspicious", ShieldAlert, "alarm", "Looks like a scam. Read the reasons"], unverified: ["Unverified", CircleHelp, "dashed", "Not checked yet"],
});
export const EMAIL = make({
  valid: ["Verified", Check, "solid", "The mail server confirmed this address exists"], accept_all: ["Accept-all", CircleHelp, "gold", "This server accepts any address, so nobody can confirm this one"], unknown: ["Unknown", CircleHelp, "dashed", "The mail server wouldn't say"],
  invalid: ["Invalid", X, "alarm", "This address doesn't work"], unverified: ["Not verified", Hourglass, "dashed", "Nobody has checked this address yet"],
});
export const ORIGIN = make({
  public: ["Published by the company", Check, "line"], provider: ["Found by a provider", Check, "line"], inferred: ["Guessed from a pattern", CircleHelp, "dashed", "Built from how this company writes other addresses. It may be wrong"], user: ["Added by you", PenLine, "faded"],
});
export const APP = make({
  saved: ["Saved", Check, "faded"], preparing: ["Preparing", Hourglass, "dashed"], ready_for_review: ["Ready for review", CircleHelp, "gold"], approved: ["Approved", Stamp, "line"], submitted: ["Submitted", Check, "solid"], confirmation_pending: ["Confirmation pending", Hourglass, "gold"],
  application_failed: ["Application failed", X, "alarm"], interview: ["Interview", Send, "solid"], rejected: ["Rejected", CircleSlash, "faded"], offer: ["Offer", Stamp, "solid"], withdrawn: ["Withdrawn", Ban, "faded"],
});
export const CLAIM = make({
  verified: ["Verified", ShieldCheck, "solid", "We checked the evidence ourselves"], user_confirmed: ["Confirmed by you", Check, "line"], unverified: ["Check this", CircleHelp, "gold", "Read from a file or profile. It isn't used until you confirm it"], needs_evidence: ["Needs evidence", Hourglass, "dashed", "Not used until you add something to back it up"], rejected: ["Not used", CircleSlash, "faded"],
});
/** How an outside service, a person's access or a plan is doing. Only administrators see these. */
export const STATE = make({
  working: ["Working", Check, "line"], ready: ["Ready, not used yet", Check, "faded"], failing: ["Failing", X, "alarm"], missing: ["Not set up", CircleHelp, "gold"], off: ["Switched off", Ban, "dashed"], suspended: ["Suspended", Ban, "alarm"], admin: ["Administrator", ShieldCheck, "solid"], hidden: ["Not offered", Ban, "dashed"], unlisted: ["Not in Razorpay yet", CircleHelp, "gold", "Save this plan to add it there"],
});
export const COMPANY = make({ verified: ["Verified", ShieldCheck, "solid"], likely: ["Likely genuine", Check, "line"], unverified: ["Unverified", CircleHelp, "dashed"] });
export const SOURCE = make({ ok: ["Checked", Check, "line"], partial: ["Partly checked", CircleHelp, "gold"], failed: ["Failed", X, "alarm"], not_configured: ["Not connected", Ban, "dashed"] });
export const RUN = make({ none: ["Not researched", CircleHelp, "dashed"], queued: ["Waiting to start", Hourglass, "dashed"], running: ["Researching", Hourglass, "gold"], done: ["Researched", Check, "line"], partial: ["Partly researched", CircleHelp, "gold"], failed: ["Research failed", X, "alarm"] });
export const DRAFT = make({ draft: ["Draft", PenLine, "faded"], approved: ["Sending soon", Hourglass, "gold"], sending: ["Sending", Hourglass, "gold"], sent: ["Sent", Send, "solid"], failed: ["Not sent", X, "alarm"], unknown: ["Can't tell if it was sent", CircleHelp, "alarm"] });

/** Why something has the status it has. */
export function Reasons({ list, className }: { list: { effect: "for" | "against" | "neutral"; text: string }[]; className?: string }) {
  const Icon = { for: Check, against: X, neutral: CircleHelp };
  return <ul className={cx("grid gap-2", className)}>{list.map((r, i) => { const I = Icon[r.effect]; return <li key={i} className="grid grid-cols-[1.1rem_1fr] gap-2.5"><I size={17} className={cx("mt-1", r.effect === "against" ? "text-alarm" : "text-soft")} aria-hidden="true" /><span><span className="sr-only">{{ for: "In its favour: ", against: "Against it: ", neutral: "Note: " }[r.effect]}</span>{r.text}</span></li>; })}</ul>;
}
export const Line = ({ icon, children, className }: { icon: ReactNode; children: ReactNode; className?: string }) => <span className={cx("inline-flex items-center gap-1.5", className)}>{icon}{children}</span>;
