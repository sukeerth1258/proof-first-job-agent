"use client";
import { Compass, Globe, Plus, RefreshCw, Search, UserPlus, Users } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { SheetButton } from "@/components/dialog";
import { Tray } from "@/components/selection";
import { useAct } from "@/components/toast";
import { Button, Field, Input, Note, Select } from "@/components/ui";
import { cx, listOf, plural } from "@/lib/format";
import { FAMILIES, FAMILY_NAME, type Family } from "@/lib/roles";
import { rpc, type RpcOutput } from "@/lib/rpc";

export type Act = ReturnType<typeof useAct>["act"];
const field = (e: FormEvent<HTMLFormElement>) => { e.preventDefault(); const f = new FormData(e.currentTarget); return (k: string) => String(f.get(k) ?? "").trim(); };
export const research = (act: Act, ids: string[]) => act(() => rpc("companies.research", { ids }), { working: "Starting", done: ids.length === 1 ? "Reading their website now" : `Looking into ${plural(ids.length, "company", "companies")}` });
export const FamilySelect = ({ id, value, onChange, className }: { id: string; value: Family; onChange: (f: Family) => void; className?: string }) => <Select id={id} value={value} className={className} onChange={(e) => onChange(e.target.value as Family)}>{FAMILIES.map((f) => <option key={f} value={f}>{FAMILY_NAME[f]}</option>)}</Select>;

export function AddCompany() {
  const router = useRouter(), { act, busy } = useAct();
  return (
    <SheetButton label="Add a company" icon={<Plus size={17} />} title="Add a company" lead="Give us their website and we’ll read what they say about themselves.">
      {(close) => (
        <form className="grid gap-5" onSubmit={(e) => { const g = field(e); void act(async () => { const id = await rpc("companies.add", { name: g("name"), website: g("website") }); await rpc("companies.research", { ids: [id] }); return id; }, { working: "Adding it", done: "Added. Reading their website now", stay: true, then: (id) => { close(); router.push(`/companies/${id}`); } }); }}>
          <Field id="c-name" label="Name"><Input id="c-name" name="name" required maxLength={200} /></Field>
          <Field id="c-web" label="Website"><Input id="c-web" name="website" required maxLength={300} inputMode="url" placeholder="example.com" /></Field>
          <div><Button type="submit" tone="solid" busy={busy}>Add it</Button></div>
        </form>
      )}
    </SheetButton>
  );
}
export function Discover({ hunter }: { hunter: boolean }) {
  const { act, busy } = useAct(), [found, setFound] = useState<RpcOutput<"companies.discover"> | null>(null), [added, setAdded] = useState<string[]>([]);
  return (
    <SheetButton label="Discover more" icon={<Compass size={17} />} title="Discover companies" lead="Describe the kind of company you’re after and Hunter suggests some.">
      {() => (hunter ? (
        <div className="grid gap-6">
          <form className="grid gap-4" onSubmit={(e) => { const g = field(e); void act(() => rpc("companies.discover", { query: g("q") }), { working: "Asking Hunter", stay: true, then: setFound }); }}>
            <Field id="d-q" label="What are you looking for?"><Input id="d-q" name="q" required maxLength={300} placeholder="Climate software companies in India" /></Field>
            <div><Button type="submit" tone="solid" busy={busy} icon={<Search size={17} />}>Search</Button></div>
          </form>
          {found && (found.length ? <ul className="divide-y border-y">{found.map((c) => <li key={c.domain} className="flex items-center justify-between gap-4 py-3"><span><span className="font-semibold">{c.name}</span><span className="block text-soft">{c.domain}</span></span><Button size="sm" disabled={busy || added.includes(c.domain)} onClick={() => void act(async () => { const id = await rpc("companies.add", { name: c.name, website: c.domain }); await rpc("companies.research", { ids: [id] }); return id; }, { done: `${c.name} added`, then: () => setAdded((l) => [...l, c.domain]) })}>{added.includes(c.domain) ? "Added" : "Add"}</Button></li>)}</ul> : <p className="text-soft">Hunter had no suggestions for that. Try describing it another way.</p>)}
        </div>
      ) : <Note>Hunter isn’t connected on this site, so we can’t suggest companies. You can still add any company by its website, or find them through <Link href="/jobs" className="link">job search</Link>.</Note>)}
    </SheetButton>
  );
}
export function Website({ id, name, hunter }: { id: string; name: string; hunter: boolean }) {
  const { act, busy } = useAct(), [site, setSite] = useState("");
  const save = () => act(async () => { await rpc("companies.setDomain", { id, website: site }); await rpc("companies.research", { ids: [id] }); return null; }, { working: "Saving", done: "Saved. Reading their website now" });
  return (
    <form className="grid max-w-xl gap-4" onSubmit={(e) => { e.preventDefault(); void save(); }}>
      <p>We found {name} through a job site that doesn’t say what their website is. Once we know it, we can look into them.</p>
      <Field id="w-site" label="Their website"><Input id="w-site" value={site} onChange={(e) => setSite(e.target.value)} required maxLength={300} inputMode="url" placeholder="example.com" /></Field>
      <div className="flex flex-wrap gap-2.5"><Button type="submit" tone="solid" busy={busy} icon={<Globe size={17} />}>Save and look into them</Button>
        {hunter && <Button disabled={busy} onClick={() => void act(() => rpc("companies.findDomain", { id }), { working: "Asking Hunter", stay: true, done: (d) => (d ? { title: `Hunter suggests ${d}`, detail: "Check it’s the right company before you save it." } : { state: "partial", title: "Hunter doesn’t know this one" }), then: (d) => { if (d) setSite(d); } })}>Suggest one</Button>}</div>
    </form>
  );
}
export function Research({ id, running, done }: { id: string; running: boolean; done: boolean }) {
  const { act, busy } = useAct();
  return <Button tone={done ? "soft" : "solid"} busy={busy || running} icon={<RefreshCw size={17} />} onClick={() => void research(act, [id])}>{running ? "Reading their website" : done ? "Look again" : "Look into them"}</Button>;
}
type Found = RpcOutput<"contacts.find">;
export function FindPeople({ companyId, job, family: first, hunter }: { companyId: string; job: { id: string; title: string } | null; family: Family; hunter: boolean }) {
  const { act, busy } = useAct(), [family, setFamily] = useState(first), [last, setLast] = useState<Found | null>(null);
  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-end gap-3">
        <Field id="p-family" label={job ? `Who decides on ${job.title}?` : "Which department?"} className="min-w-[14rem] flex-1 sm:max-w-sm"><FamilySelect id="p-family" value={family} onChange={setFamily} /></Field>
        <Button tone="solid" busy={busy} icon={<Users size={17} />} onClick={() => void act(() => rpc("contacts.find", { companyId, jobId: job?.id, family }), { working: "Looking for the right people", then: setLast, done: (r) => ({ state: r.found ? "done" : "partial", title: r.found ? `Found ${plural(r.found, "person", "people")}` : "Nobody we can be sure of" }) })}>Find people</Button>
      </div>
      {last ? <Note tone={last.found ? "plain" : "gold"}>{!last.found && <p>The people to look for would be {listOf(last.titles)}.</p>}{last.notes.map((n) => <p key={n}>{n}</p>)}{last.found > 0 && !last.notes.length && <p>We looked for {listOf(last.titles)} first, then the founders, then recruiters.</p>}</Note>
        : <p className="small text-soft">We start with what the company publishes about itself{hunter ? ", then ask Hunter, which uses one contact lookup if it finds someone" : ". Hunter isn’t connected on this site, so we stop there"}.</p>}
    </div>
  );
}
export function AddPerson({ companyId, tone = "quiet" }: { companyId?: string; tone?: "quiet" | "soft" }) {
  const { act, busy } = useAct();
  return (
    <SheetButton label="Add someone yourself" icon={<UserPlus size={17} />} tone={tone} title="Add someone" lead="For a person you’ve met, or found somewhere public.">
      {(close) => (
        <form className="grid gap-5 sm:grid-cols-2" onSubmit={(e) => { const g = field(e), link = g("source"); void act(async () => { const at = companyId ?? (await rpc("companies.add", { name: g("company"), website: g("website") })); return rpc("contacts.add", { companyId: at, name: g("name"), title: g("title") || null, email: g("email") || null, sourceUrl: link ? (/^https?:\/\//i.test(link) ? link : `https://${link}`) : null }); }, { done: "Added", then: close }); }}>
          <Field id="a-name" label="Name"><Input id="a-name" name="name" required maxLength={200} /></Field>
          <Field id="a-title" label="Role"><Input id="a-title" name="title" maxLength={200} placeholder="Head of Engineering" /></Field>
          {!companyId && <><Field id="a-company" label="Company"><Input id="a-company" name="company" required maxLength={200} /></Field><Field id="a-web" label="Company website"><Input id="a-web" name="website" required maxLength={300} inputMode="url" placeholder="example.com" /></Field></>}
          <Field id="a-email" label="Work email" hint="Only one they’ve shared for work"><Input id="a-email" name="email" type="email" maxLength={200} aria-describedby="a-email-hint" /></Field>
          <Field id="a-source" label="Where you found it" hint="A public page, if there is one"><Input id="a-source" name="source" maxLength={500} inputMode="url" aria-describedby="a-source-hint" /></Field>
          <div className="sm:col-span-2"><Button type="submit" tone="solid" busy={busy}>Add them</Button></div>
        </form>
      )}
    </SheetButton>
  );
}
const across = (act: Act, companyIds: string[], family: Family) => act(() => rpc("contacts.findAcross", { companyIds, family }), { working: `Looking across ${plural(companyIds.length, "company", "companies")}`, done: (r) => ({ state: r.found ? "done" : "partial", title: r.found ? `Found ${plural(r.found, "person", "people")}` : "Nobody found", detail: r.notes.join(" ") || undefined, action: r.found ? { label: "See them", href: "/contacts" } : undefined }) });
export function CompanyTray({ hunter }: { hunter: boolean }) {
  const { act } = useAct(), [family, setFamily] = useState<Family>("engineering");
  return (
    <Tray noun="company" many="companies" actions={[
      { label: "Look into them", icon: <RefreshCw size={16} />, tone: "solid", max: 10, run: (l) => research(act, l.map((x) => x.id)) },
      ...(hunter ? [{ label: "Find people", icon: <Users size={16} />, max: 20, run: (l: { id: string }[]) => across(act, l.map((x) => x.id), family) }] : []),
    ]}>{hunter && <label><span className="sr-only">Department</span><FamilySelect id="t-family" value={family} onChange={setFamily} className="!w-auto !rounded-full !py-1.5" /></label>}</Tray>
  );
}
/** One question to Hunter about several companies at once. */
export function Across({ companies, hunter }: { companies: { id: string; name: string; domain: string }[]; hunter: boolean }) {
  const { act, busy } = useAct(), [on, setOn] = useState<string[]>([]), [family, setFamily] = useState<Family>("engineering");
  return (
    <SheetButton label="Search several companies" icon={<Users size={17} />} title="Search several companies" lead="One lookup, up to 20 companies, for one department." wide>
      {(close) => (!hunter ? <Note>This needs Hunter, which isn’t connected on this site. You can still open each company and use what it publishes itself.</Note> : !companies.length ? <Note>None of the companies here has a known website yet. Open one and add it.</Note> : (
        <div className="grid gap-5">
          <Field id="x-family" label="Department" className="max-w-xs"><FamilySelect id="x-family" value={family} onChange={setFamily} /></Field>
          <fieldset><legend className="mb-2 font-semibold">Companies</legend><div className="flex flex-wrap gap-2">{companies.map((c) => <label key={c.id} className={cx("cursor-pointer rounded-full border border-line-strong px-4 py-2 has-checked:border-accent has-checked:bg-accent has-checked:text-on-accent has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-(--ring)", on.length >= 20 && !on.includes(c.id) && "opacity-50")}><input type="checkbox" className="sr-only" checked={on.includes(c.id)} disabled={on.length >= 20 && !on.includes(c.id)} onChange={(e) => setOn((l) => (e.target.checked ? [...l, c.id] : l.filter((x) => x !== c.id)))} />{c.name}</label>)}</div></fieldset>
          <div><Button tone="solid" busy={busy} disabled={!on.length} onClick={() => void across(act, on, family).then((r) => { if (r) close(); })}>Search {on.length ? plural(on.length, "company", "companies") : ""}</Button></div>
        </div>
      ))}
    </SheetButton>
  );
}
