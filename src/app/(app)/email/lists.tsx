"use client";
import { MessageSquareReply, Trash2 } from "lucide-react";
import Link from "next/link";
import { Pick, PickAll, Tray, type Picked } from "@/components/selection";
import { DRAFT } from "@/components/status";
import { useAct } from "@/components/toast";
import { Button, Tag } from "@/components/ui";
import { When } from "@/components/when";
import { plural } from "@/lib/format";
import { rpc } from "@/lib/rpc";
import type { Draft, Sent } from "@/server/services/email";

const who = (x: { to_name: string | null; to_email: string }) => x.to_name ?? x.to_email, item = (d: Draft): Picked => ({ id: d.id, title: who(d), sub: d.subject || undefined });
export function Drafts({ list }: { list: Draft[] }) {
  const { act } = useAct(), free = list.filter((d) => ["draft", "failed"].includes(d.status));
  return (
    <>
      {free.length > 1 && <div className="mb-3 px-1"><PickAll items={free.map(item)} noun="every draft" /></div>}
      <ul className="glass fold divide-y">{list.map((d) => (
        <li key={d.id} className="grid grid-cols-[auto_minmax(0,1fr)] items-start gap-x-4 gap-y-2 px-4 py-5 sm:px-6">
          {free.includes(d) ? <Pick item={item(d)} className="mt-0.5" /> : <span className="size-6" />}
          <div className="grid gap-1"><div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5"><h3 className="title-sm [overflow-wrap:anywhere]"><Link href={`/email/${d.id}`} className="underline-offset-4 hover:underline">{who(d)}</Link></h3><DRAFT.Chip of={d.status} /></div>
            <p className="[overflow-wrap:anywhere]">{d.subject || <span className="text-soft">No subject yet</span>}</p>
            <p className="small text-soft">{[d.kind === "follow_up" ? "A follow-up" : null, d.job_title ? `About ${d.job_title}` : null, d.company_name].filter(Boolean).join(", ")}{(d.job_title || d.company_name || d.kind === "follow_up") && ", "}changed <When at={d.updated_at} /></p>
            {d.status === "failed" && d.error && <p className="small text-alarm">{d.error}</p>}</div>
        </li>
      ))}</ul>
      <Tray noun="draft" actions={[{ label: "Delete", icon: <Trash2 size={16} />, tone: "alarm", sensitive: { title: (n) => `Delete ${plural(n, "draft")}?`, ask: "Drafts you haven’t sent can’t be brought back.", yes: "Delete", hold: "Hold to delete" }, run: (l) => act(() => rpc("email.delete", { ids: l.map((x) => x.id) }), { done: (n) => `${plural(n, "draft")} deleted` }) }]} />
    </>
  );
}
export function SentList({ list }: { list: Sent[] }) {
  const { act, busy } = useAct();
  return (
    <ul className="divide-y border-y">{list.map((s) => (
      <li key={s.id}><details className="group"><summary className="grid cursor-pointer gap-x-5 gap-y-1 py-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-start"><span className="min-w-0"><span className="font-semibold underline-offset-4 group-hover:underline">{who(s)}</span><span className="block [overflow-wrap:anywhere]">{s.subject}</span><span className="small block text-soft">{s.job_title ? `${s.job_title}, ` : ""}<When at={s.sent_at ?? s.created_at} as="time" /></span></span>
        <span>{s.replied_at ? <Tag tone="solid"><MessageSquareReply size={14} aria-hidden="true" />They replied</Tag> : <DRAFT.Chip of={s.status as Draft["status"]} />}</span></summary>
        <div className="pb-6"><p className="max-w-[72ch] rounded-[4px_18px_18px_18px] bg-wash px-5 py-4 whitespace-pre-wrap [overflow-wrap:anywhere]">{s.body}</p>{s.error && <p className="small mt-2 text-alarm">{s.error}</p>}
          <div className="mt-3 flex flex-wrap items-center gap-3">{s.status === "sent" && !s.replied_at && <Button size="sm" busy={busy} icon={<MessageSquareReply size={16} />} onClick={() => void act(() => rpc("email.replied", { id: s.id }), { done: "Good news. We’ve cancelled the follow-up" })}>They replied</Button>}{s.gmail_message_id && s.gmail_message_id !== "confirmed-by-user" && <span className="small text-soft">Gmail’s reference for it is {s.gmail_message_id}</span>}</div></div></details></li>
    ))}</ul>
  );
}
