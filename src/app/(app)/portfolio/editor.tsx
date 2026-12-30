"use client";
import { Check, Copy, Globe, Monitor, Plus, Save, Smartphone, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useDeferredValue, useMemo, useState } from "react";
import { ActionBar } from "@/components/action-bar";
import { Backing } from "@/components/backing";
import { SheetButton } from "@/components/dialog";
import { focusSpot } from "@/components/paper";
import { useUnsaved } from "@/components/poll";
import { PortfolioView, type PortfolioTemplate } from "@/components/portfolio-view";
import { useAct } from "@/components/toast";
import { Button, Check as Tick, Field, Heading, Input, OutLink, Pane } from "@/components/ui";
import { portfolioWarnings } from "@/lib/checks";
import { assemblePortfolio, PORTFOLIO_TEMPLATES, type PortfolioContent } from "@/lib/documents";
import { cx } from "@/lib/format";
import { shrink } from "@/lib/picture";
import { CLAIM_LABEL } from "@/lib/profile";
import { rpc, upload } from "@/lib/rpc";
import type { UsableClaim } from "@/server/services/profile";
import type { PortfolioRow } from "@/server/services/studio";

const LOOKS: Record<PortfolioTemplate, [string, string]> = { folio: ["Folio", "Big pictures, one project at a time"], ledger: ["Ledger", "Quiet, and reads like an index"], studio: ["Studio", "Dark wine, edge to edge"] };
const useChecks = (c: PortfolioContent, claims: UsableClaim[]) => useMemo(() => { const problems = portfolioWarnings(c, claims); return { problems, flags: new Map(problems.map((p) => [p.at!, p.why])) }; }, [c, claims]);
const NOBODY = { full_name: "", headline: null, summary: null, contact_email: null, phone: null, city: null, country: null, linkedin_url: null, github_url: null, portfolio_url: null };

export function PortfolioEditor({ row, claims, origin }: { row: PortfolioRow; claims: UsableClaim[]; origin: string }) {
  const router = useRouter(), { act, busy } = useAct(), [now, setNow] = useState(() => ({ slug: row.slug, template: row.template, content: row.content })), [saved, setSaved] = useState(now), [phone, setPhone] = useState(false), [link, setLink] = useState("");
  const dirty = now !== saved, c = now.content, slow = useDeferredValue(c), { problems, flags } = useChecks(slow, claims), host = origin.replace(/^https?:\/\//, ""), address = `${host}/p/${saved.slug}`, slugOk = /^[a-z0-9](?:[a-z0-9-]{1,38}[a-z0-9])$/.test(now.slug);
  useUnsaved(dirty);
  const set = (f: (p: PortfolioContent) => PortfolioContent) => setNow((o) => ({ ...o, content: f(o.content) }));
  const save = () => act(() => rpc("portfolio.save", now), { done: "Saved", then: () => setSaved(now) });
  const picture = (at: string, file: File) => void act(async () => upload("image", await shrink(file)), { working: "Adding the picture", done: "Picture added. Save to keep it", stay: true, then: ({ id }) => set((p) => (at === "me" ? { ...p, imageId: id } : { ...p, projects: p.projects.map((x) => (x.id === at ? { ...x, imageId: id } : x)) })) });
  const used = new Set([...c.projects, ...c.experience, ...c.certifications].map((x) => x.claimId)), names = new Set(c.skills.map((s) => s.toLowerCase()));
  const spare = claims.filter((x) => (x.kind === "skill" ? !names.has(x.title.toLowerCase()) : ["project", "experience", "internship", "certification"].includes(x.kind) && !used.has(x.id)));
  const add = (claim: UsableClaim) => {
    const one = assemblePortfolio(NOBODY, [claim]);
    set((p) => ({ ...p, projects: [...p.projects, ...one.projects], experience: [...p.experience, ...one.experience], certifications: [...p.certifications, ...one.certifications], skills: [...p.skills, ...one.skills] }));
    focusSpot(claim.kind === "project" ? `project:${claim.id}` : claim.kind === "skill" ? `skill:${claim.title}` : `work:${claim.id}`);
  };
  const refresh = (id: string) => { const claim = claims.find((x) => x.id === id); if (claim) set((p) => ({ ...p, projects: p.projects.map((x) => (x.claimId === id ? { ...x, title: claim.title } : x)), experience: p.experience.map((x) => (x.claimId === id ? { ...x, title: claim.title, organisation: claim.data.organisation ?? "" } : x)), certifications: p.certifications.map((x) => (x.claimId === id ? { ...x, title: claim.title } : x)) })); };
  const addLink = () => { const l = link.trim(); if (!l) return; set((p) => ({ ...p, contact: { ...p.contact, links: [...p.contact.links, /^https?:\/\//i.test(l) ? l : `https://${l}`].slice(0, 8) } })); setLink(""); };
  const copy = () => act(() => navigator.clipboard.writeText(`${origin}/p/${saved.slug}`).then(() => true), { done: "Address copied", stay: true });

  return (
    <div className="grid items-start gap-x-10 gap-y-10 xl:grid-cols-[minmax(0,1fr)_minmax(19rem,22rem)]">
      <div className="min-w-0">
        <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
          <fieldset className="min-w-0"><legend className="mb-2 font-semibold">Look</legend><div className="flex flex-wrap gap-2">{PORTFOLIO_TEMPLATES.map((t) => (
            <label key={t} className="flex cursor-pointer items-center gap-2 rounded-full border border-line-strong px-4 py-2 hover:border-current has-checked:border-accent has-checked:bg-accent has-checked:text-on-accent has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-(--ring)"><input type="radio" name="look" className="sr-only" checked={now.template === t} onChange={() => setNow((o) => ({ ...o, template: t }))} />{now.template === t && <Check size={15} aria-hidden="true" />}<span>{LOOKS[t][0]}</span></label>
          ))}</div><p className="small mt-2 text-soft">{LOOKS[now.template][1]}.</p></fieldset>
          <div className="flex gap-1 max-lg:hidden" role="group" aria-label="Preview size">{([[false, "As on a computer", Monitor], [true, "As on a phone", Smartphone]] as const).map(([v, label, Icon]) => <button key={label} type="button" aria-pressed={phone === v} aria-label={label} title={label} onClick={() => setPhone(v)} className="grid size-10 place-items-center rounded-full border border-transparent aria-pressed:border-line-strong aria-pressed:bg-wash"><Icon size={18} /></button>)}</div>
        </div>
        <div className={cx("overflow-clip rounded-[22px_22px_22px_5px] border border-line-strong shadow-[0_50px_90px_-60px_var(--shade)] transition-[max-width] duration-300", phone ? "mx-auto max-w-[24.5rem]" : "max-w-full")}>
          <PortfolioView content={c} template={now.template} src={(id) => `/api/documents/${id}?inline`} flags={flags} edit={{ set, picture }} />
        </div>
      </div>
      <aside aria-label="Settings for this page" className="grid gap-7 xl:sticky xl:top-36">
        <Pane level="glass-strong"><Heading>{!row.published ? "Only you can see this" : row.dirty || dirty ? "Your page shows an older version" : "Your page is up to date"}</Heading>
          {row.published ? <div className="grid gap-3"><p className="[overflow-wrap:anywhere]"><OutLink href={`${origin}/p/${saved.slug}`}>{address}</OutLink></p><div className="flex flex-wrap gap-2"><Button size="sm" icon={<Copy size={15} />} onClick={() => void copy()}>Copy address</Button><Button size="sm" tone="quiet" busy={busy} onClick={() => void act(() => rpc("portfolio.publish", { on: false }), { done: "Your page is down. Nobody else can see it now" })}>Take it down</Button></div></div>
            : <p className="text-soft">Publish it when it’s ready. Anyone who has the address will be able to open it. We ask search engines not to list it.</p>}</Pane>
        <Backing problems={problems} onStale={refresh} says="We check what you write here against what you’ve confirmed, as you type." />
        <Pane><Heading>Address and contact</Heading><div className="grid gap-5">
          <Field id="slug" label="Address" hint={row.published && now.slug !== saved.slug ? "The old address stops working as soon as you save." : `${host}/p/${now.slug || "your-name"}`} error={now.slug && !slugOk ? "Use 3 to 40 small letters, numbers and hyphens." : undefined}><Input id="slug" value={now.slug} maxLength={40} spellCheck={false} autoCapitalize="none" onChange={(e) => setNow((o) => ({ ...o, slug: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "-") }))} /></Field>
          <Tick checked={c.contact.showEmail} disabled={!c.contact.email} onChange={(e) => set((p) => ({ ...p, contact: { ...p.contact, showEmail: e.target.checked } }))} label="Show my email address" hint={c.contact.email ? `${c.contact.email}. Addresses on public pages do attract spam.` : "Add an email address to your profile first."} />
          <div><p className="mb-1.5 font-semibold">Links</p>{c.contact.links.length > 0 && <ul className="mb-2 grid gap-1">{c.contact.links.map((l, i) => <li key={`${l}${i}`} className="flex items-center justify-between gap-2"><span className="min-w-0 truncate">{l.replace(/^https?:\/\/(www\.)?/, "")}</span><button type="button" aria-label={`Take out ${l}`} onClick={() => set((p) => ({ ...p, contact: { ...p.contact, links: p.contact.links.filter((_, k) => k !== i) } }))} className="grid size-9 shrink-0 place-items-center rounded-full hover:bg-wash"><X size={16} /></button></li>)}</ul>}
            {c.contact.links.length < 8 && <div className="flex gap-2"><Input aria-label="A link to add" placeholder="github.com/you" value={link} onChange={(e) => setLink(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addLink(); } }} /><Button size="icon" aria-label="Add this link" disabled={!link.trim()} onClick={addLink}><Plus size={18} /></Button></div>}</div>
        </div></Pane>
        <Pane><Heading>From your proof vault</Heading>
          {spare.length ? <ul className="scroll-quiet -mr-3 grid max-h-72 gap-1 overflow-y-auto pr-3">{spare.map((x) => <li key={x.id}><button type="button" onClick={() => add(x)} className="flex w-full items-start gap-2.5 rounded-xl px-2 py-1.5 text-left hover:bg-wash"><Plus size={16} className="mt-1 shrink-0 text-soft" aria-hidden="true" /><span><span className="block">{x.title}</span><span className="small text-soft">{CLAIM_LABEL[x.kind]}</span></span></button></li>)}</ul> : <p className="text-soft">Every project, job, certificate and skill you’ve confirmed is on the page.</p>}</Pane>
      </aside>
      <ActionBar status={dirty ? "You have unsaved changes" : row.published ? (row.dirty ? "Saved, not published yet" : "Saved and published") : "Saved"}>
        <Button size="sm" tone={dirty ? "solid" : "soft"} busy={busy} disabled={!dirty || !slugOk} icon={<Save size={16} />} onClick={() => void save()}>Save</Button>
        <SheetButton label={row.published ? "Publish changes" : "Publish"} size="sm" tone={dirty ? "soft" : "solid"} icon={<Globe size={16} />} title={row.published ? "Publish the changes?" : "Put this page on the web?"} lead={`Anyone with the address ${host}/p/${now.slug} will be able to open it.`}>
          {(close) => <div className="grid gap-5"><ul className="grid list-disc gap-1.5 pl-5"><li>It shows your name, your work and the links you’ve added.</li><li>{c.contact.showEmail ? <>It shows your email address, {c.contact.email}.</> : "It doesn’t show your email address or phone number."}</li><li>You can take it down at any time.</li></ul>
            {problems.length > 0 && <p className="text-alarm">Some lines aren’t backed up by your proof vault yet, so it can’t be published. They’re listed beside the page.</p>}
            <div><Button tone="solid" busy={busy} disabled={problems.length > 0 || !slugOk} icon={<Globe size={17} />} onClick={() => void act(async () => { if (dirty) { await rpc("portfolio.save", now); setSaved(now); } return rpc("portfolio.publish", { on: true }); }, { working: "Publishing", done: "Your page is live", then: () => { close(); router.refresh(); } })}>Publish it</Button></div></div>}
        </SheetButton>
      </ActionBar>
    </div>
  );
}
export function StartPortfolio() {
  const { act, busy } = useAct();
  return <Button tone="solid" busy={busy} onClick={() => void act(() => rpc("portfolio.start", {}), { working: "Laying out your page", done: "Here’s a first version, made from your proof vault" })}>Make my page</Button>;
}
