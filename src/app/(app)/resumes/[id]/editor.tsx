"use client";
import { ChevronLeft, Copy, FileDown, History, Plus, RotateCcw, Save, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { ActionBar } from "@/components/action-bar";
import { Backing } from "@/components/backing";
import { SheetButton } from "@/components/dialog";
import { Hold } from "@/components/hold";
import { focusSpot, ResumePaper } from "@/components/paper";
import { useUnsaved } from "@/components/poll";
import { TemplatePick } from "@/components/template-pick";
import { useAct } from "@/components/toast";
import { Button, Heading, Pane } from "@/components/ui";
import { When } from "@/components/when";
import { resumeWarnings } from "@/lib/checks";
import { itemFor, keywords, RESUME_LOOK, sectionFor, type ResumeContent, type Template } from "@/lib/documents";
import { cx, listOf, plural } from "@/lib/format";
import { CLAIM_LABEL } from "@/lib/profile";
import { download, rpc } from "@/lib/rpc";
import type { UsableClaim } from "@/server/services/profile";
import type { ResumeRow } from "@/server/services/studio";

type Job = { title: string; description: string; company: string } | null;
/** Checked against the proof vault and the advert as it's typed, a beat behind the typing. */
const useChecks = (content: ResumeContent, claims: UsableClaim[], job: Job) => useMemo(() => {
  const problems = resumeWarnings(content, claims);
  return { problems, flags: new Map(problems.map((p) => [p.at!, p.why])), words: job && keywords(content, job, claims) };
}, [content, claims, job]);
/** Leaves out blank lines and links before saving. */
const tidy = (r: ResumeContent): ResumeContent => ({ ...r, header: { ...r.header, links: r.header.links.filter((l) => l.replace(/^https?:\/\//, "").trim()) }, sections: r.sections.map((s) => ({ ...s, items: s.items.map((i) => ({ ...i, bullets: i.bullets.filter((b) => b.text.trim()) })) })) });
export function ResumeEditor({ resume, claims, job, versions }: { resume: ResumeRow; claims: UsableClaim[]; job: Job; versions: { version: number; template: Template; created_at: string }[] }) {
  const router = useRouter(), { act, busy } = useAct(), from = (r: ResumeRow) => ({ content: r.content, title: r.title, template: r.template });
  const [now, setNow] = useState(() => from(resume)), [saved, setSaved] = useState(now), [version, setVersion] = useState(resume.version), dirty = now !== saved;
  // An older version was brought back, or it was changed in another tab.
  if (resume.version > version && !dirty) { const fresh = from(resume); setVersion(resume.version); setNow(fresh); setSaved(fresh); }
  useUnsaved(dirty);
  const edit = (f: (r: ResumeContent) => ResumeContent) => setNow((o) => ({ ...o, content: f(o.content) })), r = now.content, slow = useDeferredValue(r);
  const { problems, flags, words } = useChecks(slow, claims, job);
  const used = new Set([...r.sections.flatMap((s) => s.items.map((i) => i.claimId)), ...r.skills.flatMap((s) => s.claimIds)]), spare = claims.filter((c) => !used.has(c.id) && !(c.kind === "skill" && r.skills.some((s) => s.name.toLowerCase() === c.title.toLowerCase())));

  const save = () => act(() => rpc("resumes.save", { id: resume.id, title: now.title.trim() || "Resume", template: now.template, content: tidy(r), version }), { done: "Saved", then: (v) => { const kept = { ...now, content: tidy(r) }; setVersion(v.version); setNow((n) => (n === now ? kept : n)); setSaved(kept); } });
  const get = async (format: "pdf" | "docx") => { if (dirty && (await save()) === undefined) return; await act(() => download(`/api/export/resume/${resume.id}?format=${format}`), { working: "Making the file", done: (f) => `${f.name} downloaded`, stay: true }); };
  const addClaim = (c: UsableClaim) => {
    if (c.kind === "skill") return edit((o) => ({ ...o, skills: [...o.skills, { name: c.title, claimIds: [c.id] }] }));
    const [kind, title] = sectionFor(c.kind)!;
    edit((o) => (o.sections.some((s) => s.kind === kind) ? { ...o, sections: o.sections.map((s) => (s.kind === kind ? { ...s, items: [...s.items, itemFor(c)] } : s)) } : { ...o, sections: [...o.sections, { id: kind, kind, title, items: [itemFor(c)] }] }));
    focusSpot(`item:${c.id}`);
  };
  const addWord = (name: string) => edit((o) => ({ ...o, skills: [...o.skills, { name, claimIds: claims.filter((c) => (c.kind === "skill" ? c.title : (c.data.tech ?? []).join("\n")).toLowerCase().includes(name.toLowerCase())).map((c) => c.id) }] }));
  const refresh = (id: string) => { const c = claims.find((x) => x.id === id); if (c) edit((o) => ({ ...o, sections: o.sections.map((s) => ({ ...s, items: s.items.map((i) => { const n = itemFor(c); return i.claimId === id ? { ...i, heading: n.heading, subheading: n.subheading, meta: n.meta, url: n.url } : i; }) })) })); };

  return (
    <div className="grid items-start gap-x-12 gap-y-10 xl:grid-cols-[minmax(0,1fr)_minmax(20rem,24rem)]">
      <div className="min-w-0">
        <header className="mb-7 grid gap-4">
          <Link href="/resumes" className="link inline-flex w-fit items-center gap-1"><ChevronLeft size={16} aria-hidden="true" />Resumes</Link>
          <h1 className="sr-only">{now.title}</h1>
          <input aria-label="Name of this resume" value={now.title} maxLength={200} onChange={(e) => setNow((o) => ({ ...o, title: e.target.value }))} className="title-edit" />
          {job && <p className="text-soft">For <Link href={`/jobs/${resume.job_id}`} className="link">{job.title}</Link> at {job.company}</p>}
          <TemplatePick value={now.template} onChange={(template) => setNow((o) => ({ ...o, template }))} />
        </header>
        <Measured><ResumePaper content={r} template={now.template} flags={flags} edit={edit} /></Measured>
      </div>
      <aside aria-label="Notes on this resume" className="grid gap-7 xl:sticky xl:top-36">
        <Backing problems={problems} onStale={refresh} says="We check each figure, skill and job title against what you’ve confirmed, as you type." />
        {words && <Pane><Heading>What the advert asks for</Heading>
          {words.coverage === null ? <p className="text-soft">The advert doesn’t name any skills we recognise.</p> : <div className="grid gap-5"><p>This resume names {words.present.length} of the {plural(words.present.length + words.addable.length + words.unsupported.length, "skill")} it mentions.</p>
            {words.present.length > 0 && <p className="text-soft">Already here: {listOf(words.present)}.</p>}
            {words.addable.length > 0 && <div><h3 className="mb-2 font-semibold">You have these. Add them?</h3><ul className="flex flex-wrap gap-2">{words.addable.map((w) => <li key={w}><button type="button" onClick={() => addWord(w)} className="inline-flex items-center gap-1.5 rounded-full border border-line-strong px-3 py-1 hover:border-current"><Plus size={14} aria-hidden="true" />{w}</button></li>)}</ul></div>}
            {words.unsupported.length > 0 && <p className="small text-soft">Not in your proof vault: {listOf(words.unsupported)}. Leave these out unless you’ve really used them.</p>}</div>}</Pane>}
        <Pane><Heading>From your proof vault</Heading>
          {spare.length ? <ul className="scroll-quiet -mr-3 grid max-h-80 gap-1 overflow-y-auto pr-3">{spare.map((c) => <li key={c.id}><button type="button" onClick={() => addClaim(c)} className="flex w-full items-start gap-2.5 rounded-xl px-2 py-1.5 text-left hover:bg-wash"><Plus size={16} className="mt-1 shrink-0 text-soft" aria-hidden="true" /><span><span className="block">{c.title}</span><span className="small text-soft">{[CLAIM_LABEL[c.kind], c.data.organisation].filter(Boolean).join(", ")}</span></span></button></li>)}</ul> : <p className="text-soft">Everything you’ve confirmed is already on this resume.</p>}</Pane>
      </aside>
      <ActionBar status={dirty ? "You have unsaved changes" : <>Version {version}, saved{version === resume.version && <> <When at={resume.updated_at} /></>}</>}>
        <SheetButton label={<span className="max-sm:sr-only">Versions</span>} ariaLabel="Versions" size="sm" tone="quiet" icon={<History size={16} />} title="Earlier versions" lead="Every save is kept. Bringing one back makes a new version, so nothing is lost.">
          {(close) => <ul className="divide-y">{versions.map((x) => <li key={x.version} className="flex items-center justify-between gap-4 py-3"><span><span className="font-semibold">Version {x.version}</span><span className="block text-soft">{RESUME_LOOK[x.template].name}, <When at={x.created_at} as="time" /></span></span>{x.version === version ? <span className="text-soft">This one</span> : <Button size="sm" busy={busy} disabled={dirty} title={dirty ? "Save or undo your changes first" : undefined} icon={<RotateCcw size={15} />} onClick={() => void act(() => rpc("resumes.restore", { id: resume.id, version: x.version }), { done: `Version ${x.version} is back`, then: close })}>Bring back</Button>}</li>)}</ul>}
        </SheetButton>
        <SheetButton label={<span className="sr-only">Copy or delete this resume</span>} size="sm" tone="quiet" icon={<Copy size={16} />} title="Copy or delete">
          {(close) => <div className="grid gap-8"><div className="grid justify-items-start gap-3"><p>Make a copy to change for another job.</p><Button busy={busy} icon={<Copy size={16} />} onClick={() => void act(() => rpc("resumes.duplicate", { id: resume.id }), { done: "Copied. This is the copy", stay: true, then: (id) => { close(); router.push(`/resumes/${id}`); } })}>Make a copy</Button></div>
            <div className="grid justify-items-start gap-3 border-t pt-6"><p className="flex items-center gap-2"><Trash2 size={17} aria-hidden="true" />Delete it and all its versions. This can’t be undone.</p><Hold alarm label="Hold to delete" ask="Delete this resume and every version of it?" yes="Delete it" done="Deleted" onConfirm={() => act(() => rpc("resumes.delete", { ids: [resume.id] }), { done: "Resume deleted", stay: true, then: () => { setSaved(now); router.push("/resumes"); } })} /></div></div>}
        </SheetButton>
        <Button size="sm" icon={<FileDown size={16} className="max-sm:hidden" />} disabled={busy} onClick={() => void get("docx")}>Word</Button><Button size="sm" icon={<FileDown size={16} className="max-sm:hidden" />} disabled={busy} onClick={() => void get("pdf")}>PDF</Button>
        <Button size="sm" tone="solid" busy={busy} disabled={!dirty} icon={<Save size={16} />} onClick={() => void save()}>Save</Button>
      </ActionBar>
    </div>
  );
}
/** Says how many pages it runs to, when the paper is wide enough to be true to size. */
function Measured({ children }: { children: React.ReactNode }) {
  const box = useRef<HTMLDivElement>(null), [pages, setPages] = useState(0);
  useEffect(() => {
    const el = box.current?.querySelector<HTMLElement>("[data-paper]"); if (!el) return;
    const o = new ResizeObserver(() => { const w = el.offsetWidth; setPages(w > 740 ? Math.max(1, Math.ceil(el.offsetHeight / (w * 1.4142) - 0.03)) : 0); });
    o.observe(el); return () => o.disconnect();
  }, []);
  return <div ref={box}>{children}<p className={cx("small mt-3 text-soft", !pages && "sr-only")}>{pages === 1 ? "Fits on one page." : pages ? `Runs to about ${pages} pages.` : ""}</p></div>;
}
