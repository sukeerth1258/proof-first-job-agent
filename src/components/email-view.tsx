import { CircleHelp, Paperclip, X } from "lucide-react";
import type { EmailReview } from "@/server/services/email";
import { paperFont } from "./paper-font";
import { EMAIL, ORIGIN } from "./status";
import { Facts } from "./ui";

/** The message exactly as it would leave, down to the line that lets them opt out. */
export function EmailView({ r, className }: { r: EmailReview; className?: string }) {
  const p = r.preview, gone = ["sending", "sent", "unknown"].includes(r.draft.status);
  return (
    <article aria-label="The email" className={`${paperFont.className} bg-[#fffdfa] text-[#211a1c] [color-scheme:light] shadow-[0_2px_4px_-2px_var(--shade),0_40px_80px_-46px_var(--shade)] ${className ?? ""}`}>
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 border-b border-[#4a102526] px-[clamp(1.1rem,5vw,2.75rem)] py-5 text-[0.98rem]">
        <dt className="text-[#6d5a5f]">From</dt><dd className="[overflow-wrap:anywhere]">{p.from ?? (gone ? "Your Gmail" : "Your Gmail, once it’s connected")}</dd><dt className="text-[#6d5a5f]">To</dt><dd className="[overflow-wrap:anywhere]">{p.to}</dd>
        <dt className="text-[#6d5a5f]">Subject</dt><dd className="font-semibold [overflow-wrap:anywhere]">{p.subject || "No subject yet"}</dd>
        {p.attachments.length > 0 && <><dt className="text-[#6d5a5f]">With</dt><dd className="grid gap-0.5">{p.attachments.map((a) => <span key={a} className="inline-flex items-center gap-1.5"><Paperclip size={15} aria-hidden="true" />{a}</span>)}</dd></>}
      </dl>
      <p className="max-w-[76ch] px-[clamp(1.1rem,5vw,2.75rem)] py-7 text-[1.04rem] leading-[1.6] whitespace-pre-wrap [overflow-wrap:anywhere]">{p.body}</p>
    </article>
  );
}
/** Who it's going to and what's known about the address. */
export function EmailFacts({ r }: { r: EmailReview }) {
  const d = r.draft;
  return (
    <div className="grid gap-5">
      <Facts rows={[["Who", d.to_name && `${d.to_name}${d.to_title ? `, ${d.to_title}` : ""}`], ["Company", d.company_name], ["About", d.job_title], ["Address", d.email_status && <span key="a" className="flex flex-wrap gap-2"><EMAIL.Chip of={d.email_status as "valid"} />{d.email_origin && <ORIGIN.Chip of={d.email_origin as "public"} />}</span>], ["Sent today", `${r.sentToday} of the ${r.dailyLimit} you allow in 24 hours`]]} />
      {(r.blockers.length > 0 || r.cautions.length > 0) && <ul className="grid gap-2.5 border-t pt-4">{r.blockers.map((b) => <li key={b} className="grid grid-cols-[1.1rem_1fr] gap-2.5"><X size={17} className="mt-1 text-alarm" aria-label="Stops it" />{b}</li>)}{r.cautions.map((c) => <li key={c} className="grid grid-cols-[1.1rem_1fr] gap-2.5"><CircleHelp size={17} className="mt-1 text-gold-ink" aria-label="Worth checking" />{c}</li>)}</ul>}
    </div>
  );
}
