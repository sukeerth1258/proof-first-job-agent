import { ChevronLeft } from "lucide-react";
import Link from "next/link";
import { EmailView } from "@/components/email-view";
import { Poll } from "@/components/poll";
import { Working } from "@/components/seal";
import { DRAFT } from "@/components/status";
import { Arrived } from "@/components/arrived";
import { Facts, Heading, Note, Pane } from "@/components/ui";
import { When } from "@/components/when";
import { requireViewer } from "@/server/auth";
import { load, word } from "@/server/page";
import { fullBody, listFollowUps, listSent, reviewEmail } from "@/server/services/email";
import { listLetters, listResumes } from "@/server/services/studio";
import { EmailEditor, Leaving, Settle } from "./editor";

export const metadata = { title: "Email" };
export default async function EmailPage({ params, searchParams }: PageProps<"/email/[id]">) {
  const v = await requireViewer(), { id } = await params, r = await load(id, () => reviewEmail(v.userId, id)), d = r.draft, who = d.to_name ?? d.to_email;
  const [resumes, letters, sent, follow] = await Promise.all([listResumes(v.userId), listLetters(v.userId), listSent(v.userId), listFollowUps(v.userId)]), out = sent.find((s) => s.draft_id === id), after = out && follow.find((f) => f.sent_email_id === out.id);
  const open = d.status === "draft" || d.status === "failed";
  return (
    <>
      <Arrived code={word((await searchParams).gmail, 20)} say={{ connected: "Gmail is connected" }} />
      <header className="mb-8 grid gap-3 lg:max-w-[62vw]"><Link href="/email" className="link inline-flex w-fit items-center gap-1"><ChevronLeft size={16} aria-hidden="true" />Email</Link>
        <h1 className="display-2 [overflow-wrap:anywhere]">{d.kind === "follow_up" ? "Following up with" : "To"} {who}</h1><p className="flex flex-wrap items-center gap-x-4 gap-y-2"><DRAFT.Chip of={d.status} /><span className="text-soft">{[d.to_title, d.company_name].filter(Boolean).join(", ")}</span></p></header>
      {d.status === "failed" && d.error && <Note tone="alarm" className="mb-8 max-w-prose">It wasn’t sent. {d.error}</Note>}
      {open ? <EmailEditor key={`${id}:${d.status}`} r={r} footer={fullBody({ id, body: "" }).trim()} resumes={resumes.map((x) => ({ id: x.id, title: x.title }))} letters={letters.map((x) => ({ id: x.id, title: x.title }))} />
        : <div className="grid items-start gap-x-12 gap-y-9 lg:grid-cols-[minmax(0,1fr)_minmax(18rem,23rem)]"><EmailView r={r} />
          <Pane level="glass-strong" className="grid gap-4 max-lg:order-first">
            {d.status === "approved" ? <><Heading className="!mb-0">Leaving in a moment</Heading><p className="text-soft">You approved this. It goes when the time runs out.</p>{d.effective_at && <div><Leaving id={id} until={d.effective_at} /></div>}<Poll every={2000} /></>
              : d.status === "sending" ? <><Poll every={2000} /><div className="flex items-center gap-3"><Working size={28} /><p className="title">Handing it to Gmail</p></div><p className="text-soft">We’ll say it’s sent when Gmail does.</p></>
                : d.status === "unknown" ? <><Heading className="!mb-0">Did it go out?</Heading><p className="text-soft">Gmail didn’t answer, so we can’t tell. Look in your Sent folder for “{d.subject}”, then tell us. We won’t try again on our own.</p><Settle id={id} /></>
                  : <><Heading className="!mb-0">Sent</Heading><Facts rows={[["When", out?.sent_at && <When key="w" at={out.sent_at} as="time" />], ["Reference", out?.gmail_message_id === "confirmed-by-user" ? "You found it in your Sent folder" : out?.gmail_message_id], ["Reply", out?.replied_at ? <When key="r" at={out.replied_at} as="date" /> : "Nothing recorded yet"]]} />{after && !out?.replied_at && <p className="text-soft">{after.status === "cancelled" ? "No follow-up is planned." : after.status === "sent" ? "You’ve followed up once already." : <>If you hear nothing, you can <Link href="/follow-ups" className="link">follow up</Link> from <When at={after.due_at} as="date" />.</>}</p>}</>}
          </Pane></div>}
    </>
  );
}
