"use client";
import { ChevronDown, Search as Glass, SlidersHorizontal, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createContext, useContext, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Choices } from "@/components/choices";
import { SheetButton } from "@/components/dialog";
import { SOURCE } from "@/components/status";
import { Working } from "@/components/seal";
import { Button, Field, Heading, Input, Pane, Select } from "@/components/ui";
import { When } from "@/components/when";
import { cx, listOf, plural } from "@/lib/format";
import { DAYS, extraFilters, JOB_STATUSES, STATUS_NAMES, writeFilters } from "@/lib/job-filters";
import { COUNTRIES } from "@/lib/places";
import { CURRENCIES, EMPLOYMENTS, LABELS, LEVELS, WORKPLACES } from "@/lib/profile";
import { rpc, RpcError } from "@/lib/rpc";
import type { JobFilters, SourceId, SourceResult } from "@/server/services/jobs";

export interface SourceInfo { id: SourceId; name: string; coverage: string; at: string | null; status: SourceResult["status"] | null; note: string | null; boards: number }
type Live = Partial<Record<SourceId, SourceResult | "working">>;
const INLINE = "max-w-full rounded-md border-b-2 border-line-strong bg-transparent px-1 [field-sizing:content] transition-colors hover:border-current focus:border-accent";

const Searching = createContext<[number, (n: number) => void]>([0, () => {}]);
export function SearchState({ children }: { children: ReactNode }) { const s = useState(0); return <Searching value={s}>{children}</Searching>; }
/** Says nothing was found only once every source has answered. */
export function OnceSearched({ children, meanwhile }: { children: ReactNode; meanwhile: ReactNode }) { return useContext(Searching)[0] > 0 ? meanwhile : children; }

/** Stays mounted while results change, so it can show each source as it answers. */
export function JobSearch({ filters: f, sources, roles }: { filters: JobFilters; sources: SourceInfo[]; roles: string[] }) {
  const router = useRouter(), [live, setLive] = useState<Live>({}), [open, setOpen] = useState(false), turn = useRef(0), [, setBusy] = useContext(Searching), extra = extraFilters(f), seen = writeFilters(f);
  const [typed, setTyped] = useState({ for: seen, q: f.q ?? "", country: f.country ?? "", days: f.days ? String(f.days) : "" });
  // When the address changes some other way (Back, a removed filter), the sentence follows it.
  const now = typed.for === seen ? typed : { for: seen, q: f.q ?? "", country: f.country ?? "", days: f.days ? String(f.days) : "" };
  const type = (x: Partial<typeof typed>) => setTyped({ ...now, ...x });
  const sentence = (): JobFilters => ({ ...f, q: now.q.trim() || undefined, country: now.country || undefined, days: now.days ? Number(now.days) : undefined });
  const working = Object.values(live).filter((x) => x === "working").length, results = Object.values(live).filter((x): x is SourceResult => !!x && x !== "working");

  const run = (next: JobFilters) => {
    const mine = ++turn.current, searchId = crypto.randomUUID(), v = { ...next, page: undefined, saved: undefined };
    router.push(`/jobs?${writeFilters(v)}`, { scroll: false });
    setLive(Object.fromEntries(sources.map((s) => [s.id, "working"])));
    let left = sources.length; setBusy(left);
    const query = {
      text: v.q ?? "", country: v.country, city: v.city, salaryMin: v.salaryMin, maxDaysOld: v.days && v.days <= 90 ? v.days : undefined,
      remote: v.workplace?.length === 1 && v.workplace[0] === "remote" ? true : undefined, employment: v.employment?.length === 1 ? (v.employment[0] as (typeof EMPLOYMENTS)[number]) : undefined,
    };
    for (const s of sources) void rpc("jobs.search", { source: s.id, searchId, query })
      .catch((e: unknown): SourceResult => ({ source: s.id, name: s.name, status: "failed", found: 0, inserted: 0, note: e instanceof RpcError ? e.message : "It didn’t answer.", checkedAt: new Date().toISOString(), cached: false }))
      .then((r) => { if (turn.current !== mine) return; setLive((l) => ({ ...l, [s.id]: r })); setBusy(--left); if (r.inserted) router.refresh(); });
  };
  const submit = (e: FormEvent) => { e.preventDefault(); run(sentence()); };
  const added = results.reduce((n, r) => n + r.inserted, 0), bad = results.filter((r) => r.status === "failed" || r.status === "partial").length;

  const off = sources.filter((s) => { const l = live[s.id]; return l !== "working" && (l?.status ?? s.status) === "not_configured"; });
  return (
    <div className="mb-10 grid items-start gap-x-14 gap-y-8 lg:mb-14 lg:grid-cols-[minmax(0,1fr)_minmax(18rem,22rem)]">
      <form role="search" onSubmit={submit} className="grid gap-7">
        <h1 className="sr-only">Find jobs</h1>
        <p className="font-display text-[clamp(1.9rem,1.1rem+3vw,3.9rem)] leading-[1.32] tracking-[-0.018em]">
          Show me <input aria-label="Role or skill" value={now.q} onChange={(e) => type({ q: e.target.value })} placeholder={(roles[0] ?? "backend engineer").toLowerCase()} maxLength={200} className={cx(INLINE, "min-w-[5ch]")} /> jobs in{" "}
          <Inline label="Country" value={now.country} onChange={(country) => type({ country })}><option value="">any country</option>{COUNTRIES.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}</Inline>, posted{" "}
          <Inline label="Posted" value={now.days} onChange={(days) => type({ days })}>{DAYS.map(([d, t]) => <option key={t} value={d ?? ""}>{t}</option>)}</Inline>.
        </p>
        <div className="flex flex-wrap items-center gap-2.5">
          <Button type="submit" tone="solid" busy={working > 0} icon={<Glass size={18} />}>{working ? "Searching" : "Search"}</Button>
          <SheetButton label={extra.length ? `Filters (${extra.length})` : "More filters"} icon={<SlidersHorizontal size={17} />} title="Narrow it down">{(close) => <Filters f={sentence()} sources={sources} done={(n) => { close(); run(n); }} />}</SheetButton>
          <Link href={f.saved ? "/jobs" : "/jobs?saved=1"} className="link px-2">{f.saved ? "Back to all jobs" : "Only jobs I’ve saved"}</Link>
        </div>
        {(extra.length > 0 || (!f.q && !f.saved && roles.length > 0)) && (
          <ul className="flex flex-wrap gap-2" aria-label={extra.length ? "Filters in use" : "Roles you want"}>
            {extra.length ? extra.map((x) => <li key={x.text}><Link href={`/jobs?${writeFilters(x.without)}`} scroll={false} className="inline-flex items-center gap-1.5 rounded-full bg-accent py-1.5 pr-2.5 pl-3.5 text-on-accent hover:bg-accent-press">{x.text}<X size={15} aria-hidden="true" /><span className="sr-only"> (remove)</span></Link></li>)
              : roles.slice(0, 5).map((r) => <li key={r}><button type="button" onClick={() => run({ ...sentence(), q: r })} className="rounded-full border border-line-strong px-3.5 py-1.5 hover:border-current">{r}</button></li>)}
          </ul>
        )}
      </form>
      <Pane level="glass-strong" className="max-lg:order-last lg:mt-2">
        <Heading>Where we look</Heading>
        {/* Beside the search on a wide screen. On a narrow one it's a line you can open, so the jobs come first. */}
        <p className="text-soft lg:sr-only" role="status">{working ? `Checking ${plural(working, "source")}` : results.length ? `Checked ${plural(results.length, "source")}. ${plural(added, "new job")}. ${bad ? `${bad} had trouble.` : ""}` : ""}</p>
        <button type="button" aria-expanded={open} aria-controls="sources" onClick={() => setOpen(!open)} className="link mt-1 lg:hidden">{open ? "Hide the list" : `Show all ${sources.length - off.length} places`}</button>
        <div id="sources" className={cx("max-lg:mt-4", !open && "max-lg:hidden")}>
        <ul className="grid gap-2.5">{sources.map((s) => {
          const l = live[s.id], r = l && l !== "working" ? l : null, status = r?.status ?? s.status, at = r?.checkedAt ?? s.at, note = r ? r.note : s.note;
          if (status === "not_configured" && l !== "working") return null;
          return (
            <li key={s.id}>
              <div className="flex min-h-7 items-baseline justify-between gap-3"><span className="font-semibold">{s.name}</span>
                {l === "working" ? <span className="small inline-flex items-center gap-2 text-soft"><Working size={16} />Checking</span> : status === "failed" || status === "partial" ? <SOURCE.Chip of={status} className="self-center" />
                  : <span className="small text-right text-soft">{!at ? "Not checked yet" : <>{r?.inserted ? <span className="font-semibold text-ink">{r.inserted.toLocaleString("en-IN")} new, </span> : r ? "Nothing new, " : ""}<When at={at} /></>}</span>}</div>
              {l !== "working" && (status === "failed" || status === "partial") && <p className="small text-soft">{r?.inserted ? `${plural(r.inserted, "new job")}. ` : ""}{note} Checked <When at={at} /></p>}
            </li>
          );
        })}</ul>
        {off.length > 0 && <p className="small mt-3 text-soft">Not connected on this site: {listOf(off.map((s) => s.name))}.</p>}
        <p className="small mt-4 border-t pt-4 text-soft">We search only these places, so this isn’t every job there is. <Link href="/verification#sources" className="link">What each one covers</Link></p>
        </div>
      </Pane>
    </div>
  );
}
function Inline({ label, value, onChange, children }: { label: string; value: string; onChange: (v: string) => void; children: ReactNode }) {
  return <span className="relative inline-block max-w-full"><select aria-label={label} value={value} onChange={(e) => onChange(e.target.value)} className={cx(INLINE, "appearance-none truncate pr-[0.85em] [&>option]:bg-paper [&>option]:font-sans [&>option]:text-base [&>option]:text-ink")}>{children}</select><ChevronDown aria-hidden="true" className="pointer-events-none absolute top-1/2 right-0 size-[0.62em] -translate-y-1/3 text-soft" /></span>;
}
function Filters({ f, sources, done }: { f: JobFilters; sources: SourceInfo[]; done: (f: JobFilters) => void }) {
  const [v, setV] = useState(f), set = (x: Partial<JobFilters>) => setV((o) => ({ ...o, ...x }));
  const word = (k: "city" | "company" | "industry") => ({ id: `f-${k}`, value: v[k] ?? "", maxLength: 100, onChange: (e: { target: { value: string } }) => set({ [k]: e.target.value || undefined }) });
  return (
    <form onSubmit={(e) => { e.preventDefault(); done(v); }} className="grid gap-6">
      <div className="grid gap-5 sm:grid-cols-2"><Field id="f-city" label="City"><Input {...word("city")} /></Field><Field id="f-company" label="Company"><Input {...word("company")} /></Field></div>
      <Field id="f-industry" label="Industry or department"><Input {...word("industry")} /></Field>
      <Choices legend="Where you’d work" options={WORKPLACES} names={LABELS} value={v.workplace ?? []} onChange={(x) => set({ workplace: x })} />
      <Choices legend="Kind of job" options={EMPLOYMENTS} names={LABELS} value={v.employment ?? []} onChange={(x) => set({ employment: x })} />
      <Choices legend="Level" options={LEVELS} names={LABELS} value={v.level ?? []} onChange={(x) => set({ level: x })} />
      <Choices legend="What our checks showed" options={JOB_STATUSES} names={STATUS_NAMES} value={v.status ?? []} onChange={(x) => set({ status: x })} />
      <div className="grid items-end gap-5 sm:grid-cols-[1fr_8rem_1fr]">
        <Field id="f-salary" label="Pays at least, a year" hint="Leaves out jobs that don’t publish pay"><Input id="f-salary" inputMode="numeric" value={v.salaryMin ?? ""} onChange={(e) => set({ salaryMin: Number(e.target.value.replace(/\D/g, "")) || undefined })} aria-describedby="f-salary-hint" /></Field>
        <Field id="f-currency" label="Currency"><Select id="f-currency" value={v.salaryCurrency ?? "INR"} onChange={(e) => set({ salaryCurrency: e.target.value })}>{CURRENCIES.map((c) => <option key={c}>{c}</option>)}</Select></Field>
        <Field id="f-source" label="Found on"><Select id="f-source" value={v.source ?? ""} onChange={(e) => set({ source: e.target.value || undefined })}><option value="">Anywhere we look</option>{sources.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select></Field>
      </div>
      <div className="flex flex-wrap gap-2.5"><Button type="submit" tone="solid">Search with these</Button><Button tone="quiet" onClick={() => setV({ q: f.q, country: f.country, days: f.days })}>Clear them</Button></div>
    </form>
  );
}
