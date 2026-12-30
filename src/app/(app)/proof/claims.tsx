"use client";
import { Check, FileText, Link2, Paperclip, Pencil, Plus, RefreshCw, StickyNote, X } from "lucide-react";
import { useState } from "react";
import { Sheet } from "@/components/dialog";
import { CLAIM } from "@/components/status";
import { useAct } from "@/components/toast";
import { Button, Heading, OutLink } from "@/components/ui";
import { dates } from "@/lib/documents";
import { cx, plural } from "@/lib/format";
import { CLAIM_KINDS, CLAIM_LABEL, type ClaimKind } from "@/lib/profile";
import { rpc } from "@/lib/rpc";
import type { Doc } from "@/server/services/documents";
import type { Claim, Evidence } from "@/server/services/proof";
import { ClaimForm, EvidenceForm } from "./claim-form";

type Open = { on: "add"; kind?: ClaimKind } | { on: "edit" | "evidence"; claim: Claim } | null;
const FROM = { resume: "your resume", linkedin: "your LinkedIn data", github: "GitHub", user: "you" };
const ready = (c: Claim) => c.status === "verified" || c.status === "user_confirmed";

export function Claims({ claims, docs }: { claims: Claim[]; docs: Doc[] }) {
  const [open, setOpen] = useState<Open>(null), { act, busy } = useAct();
  const pending = claims.filter((c) => c.status === "unverified" || c.status === "needs_evidence"), kept = claims.filter(ready), out = claims.filter((c) => c.status === "rejected");
  const decide = (ids: string[], decision: "confirm" | "reject" | "needs_evidence" | "delete", done: string) => void act(() => rpc("claims.decide", { ids, decision }), { done });
  const close = () => setOpen(null), empty = CLAIM_KINDS.filter((k) => !kept.some((c) => c.kind === k));
  return (
    <div className="grid gap-12">
      {pending.length > 0 && (
        <section className="glass-strong fold p-5 sm:p-7">
          <Heading aside={pending.length > 1 && <Button size="sm" busy={busy} icon={<Check size={16} />} onClick={() => decide(pending.map((c) => c.id), "confirm", `${plural(pending.length, "thing")} confirmed`)}>They’re all true</Button>}>Are these true?</Heading>
          <ul className="divide-y">{pending.map((c) => (
            <li key={c.id} className="grid gap-3 py-5 first:pt-1 last:pb-0">
              <Body c={c} from />
              <div className="flex flex-wrap gap-2"><Button size="sm" tone="solid" busy={busy} icon={<Check size={16} />} onClick={() => decide([c.id], "confirm", "Confirmed")}>That’s true</Button><Button size="sm" icon={<Pencil size={15} />} onClick={() => setOpen({ on: "edit", claim: c })}>Correct it</Button><Button size="sm" tone="quiet" busy={busy} onClick={() => decide([c.id], "reject", "It won’t be used")}>Don’t use it</Button></div>
            </li>
          ))}</ul>
        </section>
      )}
      {CLAIM_KINDS.filter((k) => kept.some((c) => c.kind === k)).map((k) => { const list = kept.filter((c) => c.kind === k); return (
        <section key={k} aria-labelledby={`k-${k}`}>
          <div className="mb-1 flex items-center justify-between gap-4"><h2 id={`k-${k}`} className="title">{CLAIM_LABEL[k]}</h2><Button size="sm" tone="quiet" icon={<Plus size={17} />} onClick={() => setOpen({ on: "add", kind: k })} aria-label={`Add to ${CLAIM_LABEL[k].toLowerCase()}`}>Add</Button></div>
          {k === "skill" ? (
            <ul className="flex flex-wrap gap-2 border-t pt-4">{list.map((c) => <li key={c.id} className="inline-flex items-center rounded-full border border-line-strong bg-glass-strong"><button type="button" onClick={() => setOpen({ on: "edit", claim: c })} className="rounded-full py-1.5 pl-3.5 pr-1 hover:underline">{c.title}</button><button type="button" aria-label={`Remove ${c.title}`} onClick={() => decide([c.id], "delete", `${c.title} removed`)} className="mr-1 rounded-full p-1.5 text-soft hover:bg-wash"><X size={14} /></button></li>)}</ul>
          ) : (
            <ul className="divide-y border-t">{list.map((c) => (
              <li key={c.id} className="group grid gap-3 py-5"><Body c={c} />
                {c.evidence.length > 0 && <ul className="grid gap-1.5">{c.evidence.map((e) => <Proof key={e.id} e={e} />)}</ul>}
                <div className="-ml-3.5 flex flex-wrap"><Button size="sm" tone="quiet" icon={<Paperclip size={15} />} onClick={() => setOpen({ on: "evidence", claim: c })}>Add evidence</Button><Button size="sm" tone="quiet" icon={<Pencil size={15} />} onClick={() => setOpen({ on: "edit", claim: c })}>Edit</Button><Button size="sm" tone="quiet" busy={busy} onClick={() => decide([c.id], "reject", "It won’t be used in anything new")}>Stop using it</Button></div>
              </li>
            ))}</ul>
          )}
        </section>
      ); })}
      {empty.length > 0 && (
        <section><Heading>{kept.length ? "Nothing here yet" : "Add it by hand"}</Heading><div className="flex flex-wrap gap-2">{empty.map((k) => <Button key={k} icon={<Plus size={17} />} onClick={() => setOpen({ on: "add", kind: k })}>{CLAIM_LABEL[k]}</Button>)}</div></section>
      )}
      {out.length > 0 && <details className="border-t pt-4"><summary className="link w-fit">{plural(out.length, "thing")} you’re not using</summary><ul className="mt-3 divide-y">{out.map((c) => <li key={c.id} className="flex flex-wrap items-center gap-3 py-3"><span className="min-w-0 flex-1 text-soft">{c.title}{c.data.organisation && `, ${c.data.organisation}`}</span><Button size="sm" onClick={() => decide([c.id], "confirm", "Back in use")}>It’s true, use it</Button><Button size="sm" tone="quiet" className="text-alarm" onClick={() => decide([c.id], "delete", "Deleted")}>Delete</Button></li>)}</ul></details>}
      <Sheet open={open?.on === "add"} onClose={close} title="Add something you’ve done">{open?.on === "add" && <ClaimForm kind={open.kind} close={close} />}</Sheet>
      <Sheet open={open?.on === "edit"} onClose={close} title="Edit">{open?.on === "edit" && <ClaimForm claim={open.claim} close={close} />}</Sheet>
      <Sheet open={open?.on === "evidence"} onClose={close} title="Back it up" lead={open?.on === "evidence" ? open.claim.title : ""}>{open?.on === "evidence" && <EvidenceForm claim={open.claim} docs={docs} close={close} />}</Sheet>
    </div>
  );
}
function Body({ c, from }: { c: Claim; from?: boolean }) {
  const when = dates(c.data);
  return (
    <div className="grid gap-1.5">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1"><p className="title-sm min-w-0">{c.title}{from && <span className="font-sans text-base text-soft">, {CLAIM_LABEL[c.kind].toLowerCase()}</span>}</p><CLAIM.Chip of={c.status} /></div>
      {(c.data.organisation || when) && <p className="text-soft">{[c.data.organisation, when].filter(Boolean).join(", ")}</p>}
      {c.description && <p className="max-w-[70ch] whitespace-pre-line">{c.description}</p>}
      {!!c.data.tech?.length && <p className="small text-soft">Used {c.data.tech.join(", ")}</p>}
      {from && c.origin !== "user" && <p className="small text-soft">From {FROM[c.origin]}{c.source_quote && <>, where it says “{c.source_quote.slice(0, 220)}{c.source_quote.length > 220 && "…"}”</>}</p>}
    </div>
  );
}
function Proof({ e }: { e: Evidence }) {
  const { act, busy } = useAct(), Icon = e.type === "file" ? FileText : e.type === "note" ? StickyNote : Link2;
  return (
    <li className="flex items-start gap-2.5 rounded-xl bg-wash px-3 py-2">
      <Icon size={16} className={cx("mt-1 shrink-0", e.check_status === "unreachable" && "text-alarm")} aria-hidden="true" />
      <div className="min-w-0 flex-1"><p className="break-words">{e.url ? <OutLink href={e.url}>{e.title}</OutLink> : e.document_id ? <a className="link" href={`/api/documents/${e.document_id}`}>{e.title}</a> : (e.note ?? e.title)}</p>
        {(e.type === "url" || e.type === "github_repo") && <p className={cx("small", e.check_status === "unreachable" ? "text-alarm" : "text-soft")}>{e.check_status === "unchecked" ? "Waiting to be checked" : e.check_detail}</p>}</div>
      {(e.type === "url" || e.type === "github_repo") && <button type="button" disabled={busy} aria-label={`Check ${e.title} again`} title="Check again" onClick={() => void act(() => rpc("evidence.recheck", { id: e.id }), { done: "Checking it again" })} className="rounded-full p-1.5 text-soft hover:bg-wash disabled:opacity-50"><RefreshCw size={15} /></button>}
      <button type="button" disabled={busy} aria-label={`Remove ${e.title}`} title="Remove" onClick={() => void act(() => rpc("evidence.remove", { id: e.id }), { done: "Evidence removed" })} className="rounded-full p-1.5 text-soft hover:bg-wash disabled:opacity-50"><X size={15} /></button>
    </li>
  );
}
