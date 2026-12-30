"use client";
import { useState, type FormEvent } from "react";
import { FileButton } from "@/components/importer";
import { Tags } from "@/components/tags";
import { useAct } from "@/components/toast";
import { Button, Check, Field, Input, Note, Select, Textarea } from "@/components/ui";
import { CLAIM_KINDS, CLAIM_LABEL, type ClaimData, type ClaimKind } from "@/lib/profile";
import { rpc } from "@/lib/rpc";
import type { Claim } from "@/server/services/proof";
import type { Doc } from "@/server/services/documents";

const ASK: Record<ClaimKind, { title: string; org?: string; text?: string; dates?: "range" | "one"; example: string }> = {
  education: { title: "Course or degree", org: "School or university", dates: "range", text: "Anything worth mentioning", example: "B.Tech in Computer Science" },
  experience: { title: "Job title", org: "Company", dates: "range", text: "What you did, one thing per line", example: "Backend developer" },
  internship: { title: "Role", org: "Company", dates: "range", text: "What you did, one thing per line", example: "Software intern" },
  project: { title: "Project name", dates: "range", text: "What it does and what you did, one thing per line", example: "Expense splitter" },
  certification: { title: "Certificate", org: "Who issued it", dates: "one", example: "AWS Cloud Practitioner" },
  skill: { title: "Skill", text: "Where you’ve used it, if you’d like to say", example: "PostgreSQL" },
  achievement: { title: "What you achieved", org: "Where or by whom", dates: "one", text: "A little more about it", example: "Won the 2024 campus hackathon" },
};
export function ClaimForm({ claim, kind: first = "experience", close }: { claim?: Claim; kind?: ClaimKind; close: () => void }) {
  const { act, busy } = useAct(), [kind, setKind] = useState<ClaimKind>(claim?.kind ?? first), [d, setD] = useState<ClaimData>(claim?.data ?? {}), ask = ASK[kind];
  const set = (v: Partial<ClaimData>) => setD((o) => ({ ...o, ...v }));
  const save = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget), v = { kind, title: String(f.get("title")), description: String(f.get("description") ?? ""), data: { ...d, ...(d.current ? { end: null } : {}) } };
    void act(() => (claim ? rpc("claims.update", { id: claim.id, claim: v }).then(() => null) : rpc("claims.add", v)), { done: claim ? "Saved" : "Added to your proof vault", then: close });
  };
  return (
    <form onSubmit={save} className="grid gap-5 sm:grid-cols-2">
      {!claim && <Field id="kind" label="What is it?" className="sm:col-span-2"><Select id="kind" value={kind} onChange={(e) => setKind(e.target.value as ClaimKind)}>{CLAIM_KINDS.map((k) => <option key={k} value={k}>{CLAIM_LABEL[k]}</option>)}</Select></Field>}
      {claim?.status === "verified" && <Note tone="gold" className="sm:col-span-2">This is verified as it’s written now. If you change it, we’ll need to check the evidence again.</Note>}
      <Field id="title" label={ask.title} className={ask.org ? "" : "sm:col-span-2"}><Input id="title" name="title" defaultValue={claim?.title} placeholder={ask.example} required maxLength={300} /></Field>
      {ask.org && <Field id="org" label={ask.org}><Input id="org" value={d.organisation ?? ""} onChange={(e) => set({ organisation: e.target.value })} maxLength={200} /></Field>}
      {ask.dates && <Field id="start" label={ask.dates === "one" ? "When" : "From"} hint="A year, or a year and month, like 2023-06"><Input id="start" value={d.start ?? ""} onChange={(e) => set({ start: e.target.value || null })} pattern="\d{4}(-\d{2})?" placeholder="2023-06" aria-describedby="start-hint" /></Field>}
      {ask.dates === "range" && <div className="grid content-start gap-2.5"><Field id="end" label="Until" hint="Leave this empty if it’s still going"><Input id="end" value={d.current ? "" : (d.end ?? "")} disabled={d.current} onChange={(e) => set({ end: e.target.value || null })} pattern="\d{4}(-\d{2})?" placeholder="2024-05" aria-describedby="end-hint" /></Field>{(kind === "experience" || kind === "internship") && <Check checked={!!d.current} onChange={(e) => set({ current: e.target.checked })} label="I still work here" />}</div>}
      {kind === "education" && <Field id="grade" label="Grade"><Input id="grade" value={d.grade ?? ""} onChange={(e) => set({ grade: e.target.value })} maxLength={60} placeholder="8.4 CGPA" /></Field>}
      {["experience", "internship"].includes(kind) && <Field id="where" label="Place"><Input id="where" value={d.location ?? ""} onChange={(e) => set({ location: e.target.value })} maxLength={120} /></Field>}
      {["project", "certification"].includes(kind) && <Field id="url" label="Link" className={kind === "project" ? "sm:col-span-2" : ""}><Input id="url" value={d.url ?? ""} onChange={(e) => set({ url: e.target.value })} inputMode="url" /></Field>}
      {["project", "experience", "internship"].includes(kind) && <Field id="tech" label="Tools and skills used" className="sm:col-span-2"><Tags id="tech" value={d.tech ?? []} onChange={(tech) => set({ tech })} placeholder="TypeScript, PostgreSQL" /></Field>}
      {ask.text && <Field id="description" label={ask.text} className="sm:col-span-2"><Textarea id="description" name="description" rows={kind === "skill" ? 2 : 5} defaultValue={claim?.description} maxLength={6000} /></Field>}
      <div className="flex flex-wrap items-center gap-2.5 sm:col-span-2"><Button type="submit" tone="solid" busy={busy}>{claim ? "Save" : "Add it"}</Button><Button tone="quiet" onClick={close}>Cancel</Button></div>
    </form>
  );
}

export function EvidenceForm({ claim, docs, close }: { claim: Claim; docs: Doc[]; close: () => void }) {
  const { act, busy } = useAct(), [type, setType] = useState<"url" | "file" | "note">("url"), files = docs.filter((d) => d.kind === "evidence" || d.kind === "image");
  const add = (v: { title: string; url?: string; documentId?: string; note?: string }) => act(() => rpc("evidence.add", { claimId: claim.id, type, ...v }), { done: type === "url" ? "Added. Checking the page now" : "Evidence added", then: close });
  const save = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget), g = (k: string) => String(f.get(k) ?? "").trim();
    if (type === "url") { const u = /^https?:\/\//i.test(g("url")) ? g("url") : `https://${g("url")}`; void add({ title: u.replace(/^https?:\/\/(www\.)?/, "").slice(0, 200), url: u }); }
    else if (type === "file") { const d = files.find((x) => x.id === g("doc")); if (d) void add({ title: d.filename, documentId: d.id }); }
    else void add({ title: g("note").slice(0, 80), note: g("note") });
  };
  return (
    <form onSubmit={save} className="grid gap-5">
      <Field id="etype" label="What do you have?"><Select id="etype" value={type} onChange={(e) => setType(e.target.value as typeof type)}><option value="url">A web page or repository</option><option value="file">A file, like a certificate</option><option value="note">Someone who can confirm it</option></Select></Field>
      {type === "url" && <Field id="url" label="Address" hint="We open the page and look for your name and this claim. If they’re there, it’s marked verified."><Input id="url" name="url" required inputMode="url" placeholder="https://" aria-describedby="url-hint" /></Field>}
      {type === "file" && <div className="grid gap-3">{files.length > 0 && <Field id="doc" label="Pick a file"><Select id="doc" name="doc">{files.map((d) => <option key={d.id} value={d.id}>{d.filename}</option>)}</Select></Field>}<div><FileButton label={files.length ? "Upload another" : "Upload a file"} kind="evidence" accept=".pdf,.docx,.png,.jpg,.jpeg,.webp" tone="soft" onDone={(id, f) => void act(() => rpc("evidence.add", { claimId: claim.id, type: "file", title: f.name.slice(0, 200), documentId: id }), { done: "Evidence added", then: close })} /></div><p className="small text-soft">We keep files as your own record. We can’t check what’s in them, so a file on its own doesn’t mark a claim verified.</p></div>}
      {type === "note" && <Field id="note" label="Who, and how to reach them" hint="Only you see this."><Textarea id="note" name="note" rows={3} required maxLength={2000} aria-describedby="note-hint" /></Field>}
      {(type !== "file" || files.length > 0) && <div><Button type="submit" tone="solid" busy={busy}>Add evidence</Button></div>}
    </form>
  );
}
