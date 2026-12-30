import { Mail, MailWarning } from "lucide-react";
import type { gmailStatus } from "@/server/services/email";
import { buttonClass } from "./ui";

/** Leaves for Google's own sign-in, and comes back to the page it was pressed on. A plain link, so nothing fetches it early. */
export const ConnectGmail = ({ back, again, size = "sm", className }: { back?: string; again?: boolean; size?: "sm" | "md"; className?: string }) => (
  <a href={`/api/oauth/google/start${back ? `?next=${encodeURIComponent(back)}` : ""}`} className={buttonClass({ tone: "solid", size }, className)}>{again ? "Connect it again" : "Connect Gmail"}</a>
);

/** Whose Gmail emails leave from, or what's missing before they can. */
export function GmailState({ g, sentToday, limit, back }: { g: Awaited<ReturnType<typeof gmailStatus>>; sentToday?: number; limit?: number; back?: string }) {
  const ended = g.account && g.status === "revoked", on = g.account && !ended, Icon = on ? Mail : MailWarning;
  return (
    <div className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3.5"><Icon size={22} className="mt-1 text-soft" aria-hidden="true" />
      <div><p className="title-sm">{!g.configured ? "Sending isn’t switched on here yet" : on ? "Sending from your Gmail" : ended ? "Google ended the connection" : "Connect your Gmail to send"}</p>
        <p className="mt-1 text-soft [overflow-wrap:anywhere]">{!g.configured ? "Whoever runs this site still has to connect it to Google. You can write and save drafts meanwhile." : on ? <>{g.account}{limit !== undefined && `. ${sentToday ?? 0} of the ${limit} you allow in 24 hours have gone.`}</> : ended ? "Connect it again and carry on where you were." : "Emails leave from your own address, so replies come straight to you. We can’t read your inbox."}</p>
        {g.configured && !on && <ConnectGmail back={back} again={!!ended} className="mt-4" />}</div>
    </div>
  );
}
