"use client";
import { ShieldQuestion } from "lucide-react";
import Link from "next/link";
import { verify, WriteTo, type JobChoice } from "@/components/person";
import { Pick, PickAll, Tray, type Picked } from "@/components/selection";
import { EMAIL, ORIGIN } from "@/components/status";
import { useAct } from "@/components/toast";
import { EmailText, Button, OutLink } from "@/components/ui";
import { When } from "@/components/when";
import { cx, plural } from "@/lib/format";
import { rpc } from "@/lib/rpc";
import type { ContactEmail } from "@/server/services/contacts";

export interface Address extends ContactEmail { person: string; role: string | null; company: { id: string; name: string }; blocked: boolean; jobs: JobChoice[] }
const picked = (a: Address): Picked => ({ id: a.id, title: a.email, sub: a.person });
export function Ledger({ list, finder, claude }: { list: Address[]; finder: boolean; claude: boolean }) {
  const { act, busy } = useAct();
  const checkAll = (l: Picked[]) => act(async () => { const out: string[] = []; for (const x of l) out.push((await rpc("contacts.verify", { emailId: x.id })).status); return out; }, { working: `Checking ${plural(l.length, "address", "addresses")}`, done: (r) => ({ state: r.every((s) => s === "valid") ? "done" : "partial", title: `${plural(r.length, "address", "addresses")} checked`, detail: Object.entries(Object.groupBy(r, (x) => x)).map(([s, n]) => `${n!.length} ${s === "pending" ? "still being checked" : EMAIL.map[s as keyof typeof EMAIL.map][0].toLowerCase()}`).join(", ") }) });
  return (
    <>
      <div className="mb-3 px-1"><PickAll items={list.map(picked)} noun="every address" /></div>
      <ul className="glass fold @container divide-y">{list.map((a) => (
        <li key={a.id} className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-2.5 px-4 py-5 sm:px-6 @4xl:grid-cols-[auto_minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,1.1fr)_auto] @4xl:gap-x-7">
          <Pick item={picked(a)} className="mt-0.5 self-start" />
          <div className="min-w-0"><p className={cx("title-sm [overflow-wrap:anywhere]", a.status === "invalid" && "line-through decoration-1")}><EmailText>{a.email}</EmailText></p><p>{a.person}{a.role && <span className="text-soft">, {a.role}</span>}</p><p className="text-soft"><Link href={`/companies/${a.company.id}`} className="link">{a.company.name}</Link></p></div>
          <div className="col-start-2 grid content-start justify-items-start gap-1.5 @4xl:col-start-auto"><EMAIL.Chip of={a.status} /><p className="small text-soft">{EMAIL.map[a.status][3]}.</p></div>
          <div className="col-start-2 grid content-start justify-items-start gap-1.5 @4xl:col-start-auto"><ORIGIN.Chip of={a.origin} /><p className="small text-soft">{a.method !== ORIGIN.map[a.origin][0] && a.method}{a.source_url && <>. <OutLink href={a.source_url}>Source</OutLink></>}</p></div>
          <div className="col-start-2 grid content-start gap-1.5 @4xl:col-start-auto @4xl:w-36"><p className="small text-soft">{a.confidence !== null && <span className="tnum block">{a.confidence}% sure</span>}{a.last_checked_at ? <>Checked <When at={a.last_checked_at} /></> : "Never checked"}</p>
            <div className="-ml-3.5 flex flex-wrap @4xl:grid @4xl:justify-items-start">{a.blocked ? <span className="small ml-3.5 text-soft">Do not contact</span> : <>{a.status !== "valid" && a.status !== "invalid" && <Button size="sm" tone="quiet" disabled={busy || !finder} title={finder ? undefined : "No email checker is connected on this site"} icon={<ShieldQuestion size={16} />} onClick={() => void verify(act, a.id)}>Check it</Button>}{a.status !== "invalid" && <WriteTo emailId={a.id} name={a.person} jobs={a.jobs} claude={claude} />}</>}</div></div>
        </li>
      ))}</ul>
      <Tray noun="address" many="addresses" actions={[{ label: "Check they work", icon: <ShieldQuestion size={16} />, tone: "solid", max: finder ? 20 : 0, run: checkAll }]} />
    </>
  );
}
