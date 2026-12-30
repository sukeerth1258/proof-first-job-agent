"use client";
import { ChevronLeft, FileDown, Plus, Save, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useDeferredValue, useMemo, useState } from "react";
import { ActionBar } from "@/components/action-bar";
import { Backing } from "@/components/backing";
import { SheetButton } from "@/components/dialog";
import { Hold } from "@/components/hold";
import { focusSpot, LetterPaper } from "@/components/paper";
import { useUnsaved } from "@/components/poll";
import { useAct } from "@/components/toast";
import { Button, Heading, Pane } from "@/components/ui";
import { When } from "@/components/when";
import { letterWarnings } from "@/lib/checks";
import type { LetterContent } from "@/lib/documents";
import { plural } from "@/lib/format";
import { CLAIM_LABEL } from "@/lib/profile";
import { download, rpc } from "@/lib/rpc";
import type { UsableClaim } from "@/server/services/profile";
import type { LetterRow } from "@/server/services/studio";

const useChecks = (p: LetterContent, claims: UsableClaim[], context: string) => useMemo(() => { const problems = letterWarnings(p, claims, context); return { problems, flags: new Map(problems.map((x) => [x.at!, x.why])) }; }, [p, claims, context]);
export function LetterEditor({ letter, claims, job, name, contact }: { letter: LetterRow; claims: UsableClaim[]; job: { title: string; company: string; context: string } | null; name: string; contact: string }) {
  const router = useRouter(), { act, busy } = useAct(), from = (l: LetterRow) => ({ title: l.title, paragraphs: l.paragraphs });
  const [now, setNow] = useState(() => from(letter)), [saved, setSaved] = useState(now), [version, setVersion] = useState(letter.version), dirty = now !== saved;
  if (letter.version > version && !dirty) { const fresh = from(letter); setVersion(letter.version); setNow(fresh); setSaved(fresh); }
  useUnsaved(dirty);
  const edit = (f: (p: LetterContent) => LetterContent) => setNow((o) => ({ ...o, paragraphs: f(o.paragraphs) })), slow = useDeferredValue(now.paragraphs), { problems, flags } = useChecks(slow, claims, job?.context ?? "");
  const words = now.paragraphs.reduce((n, x) => n + x.text.split(/\s+/).filter(Boolean).length, 0), useful = claims.filter((c) => c.kind !== "skill");
  const save = () => { const paragraphs = now.paragraphs.filter((p) => p.text.trim()); return act(() => rpc("letters.save", { id: letter.id, title: now.title.trim() || "Cover letter", paragraphs, version }), { done: "Saved", then: (v) => { const kept = { ...now, paragraphs }; setVersion(v.version); setNow((n) => (n === now ? kept : n)); setSaved(kept); } }); };
  const get = async (format: "pdf" | "docx") => { if (dirty && (await save()) === undefined) return; await act(() => download(`/api/export/letter/${letter.id}?format=${format}`), { working: "Making the file", done: (f) => `${f.name} downloaded`, stay: true }); };
  return (
    <div className="grid items-start gap-x-12 gap-y-10 xl:grid-cols-[minmax(0,1fr)_minmax(20rem,24rem)]">
      <div className="min-w-0">
        <header className="mb-7 grid gap-3">
          <Link href="/letters" className="link inline-flex w-fit items-center gap-1"><ChevronLeft size={16} aria-hidden="true" />Cover letters</Link>
          <h1 className="sr-only">{now.title}</h1>
          <input aria-label="Name of this letter" value={now.title} maxLength={200} onChange={(e) => setNow((o) => ({ ...o, title: e.target.value }))} className="title-edit" />
          {job && <p className="text-soft">For <Link href={`/jobs/${letter.job_id}`} className="link">{job.title}</Link> at {job.company}</p>}
        </header>
        <LetterPaper name={name} contact={contact} paragraphs={now.paragraphs} flags={flags} edit={edit} />
        <p className="small mt-3 text-soft">{plural(words, "word")}.{words > 400 && " Most people stop reading after about 400."} Your name and contact line come from <Link href="/profile" className="link">your profile</Link>.</p>
      </div>
      <aside aria-label="Notes on this letter" className="grid gap-7 xl:sticky xl:top-36">
        <Backing problems={problems} says="We check each figure, skill and employer you mention against what you’ve confirmed, as you type." />
        <Pane><Heading>What you could mention</Heading>
          {useful.length ? <ul className="scroll-quiet -mr-3 grid max-h-80 gap-1 overflow-y-auto pr-3">{useful.map((c) => <li key={c.id}><button type="button" disabled={now.paragraphs.length >= 12} onClick={() => { edit((l) => [...l, { text: [c.title, c.data.organisation && `at ${c.data.organisation}`].filter(Boolean).join(" ") + ". ", claimIds: [c.id] }]); focusSpot(`p:${now.paragraphs.length}`); }} className="flex w-full items-start gap-2.5 rounded-xl px-2 py-1.5 text-left hover:bg-wash disabled:opacity-50"><Plus size={16} className="mt-1 shrink-0 text-soft" aria-hidden="true" /><span><span className="block">{c.title}</span><span className="small text-soft">{[CLAIM_LABEL[c.kind], c.data.organisation].filter(Boolean).join(", ")}</span></span></button></li>)}</ul> : <p className="text-soft">Add your work and projects to <Link href="/proof" className="link">your proof vault</Link> and they’ll be listed here.</p>}</Pane>
      </aside>
      <ActionBar status={dirty ? "You have unsaved changes" : <>Saved{version === letter.version && <> <When at={letter.updated_at} /></>}</>}>
        <SheetButton label={<span className="sr-only">Delete</span>} ariaLabel="Delete this letter" size="sm" tone="quiet" icon={<Trash2 size={16} />} title="Delete this letter?" lead="This can’t be undone. Applications you’ve already approved or sent keep their own copy.">
          {() => <Hold alarm label="Hold to delete" ask="Delete this letter?" yes="Delete it" done="Deleted" onConfirm={() => act(() => rpc("letters.delete", { ids: [letter.id] }), { done: "Letter deleted", stay: true, then: () => { setSaved(now); router.push("/letters"); } })} />}
        </SheetButton>
        <Button size="sm" icon={<FileDown size={16} className="max-sm:hidden" />} disabled={busy} onClick={() => void get("docx")}>Word</Button><Button size="sm" icon={<FileDown size={16} className="max-sm:hidden" />} disabled={busy} onClick={() => void get("pdf")}>PDF</Button>
        <Button size="sm" tone="solid" busy={busy} disabled={!dirty} icon={<Save size={16} />} onClick={() => void save()}>Save</Button>
      </ActionBar>
    </div>
  );
}
