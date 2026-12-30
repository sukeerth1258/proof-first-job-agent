"use client";
import { useState, type FormEvent } from "react";
import { Choices } from "@/components/choices";
import { Tags } from "@/components/tags";
import { useAct } from "@/components/toast";
import { useUnsaved } from "@/components/poll";
import { Button, Check, Field, Input, Select, Textarea } from "@/components/ui";
import { COUNTRIES } from "@/lib/places";
import { CURRENCIES, EMPLOYMENTS, LABELS, LEVELS, WORKPLACES } from "@/lib/profile";
import { rpc, type RpcInput } from "@/lib/rpc";
import type { Preferences, Profile } from "@/server/services/profile";

const num = (v: FormDataEntryValue | null) => { const n = String(v ?? "").replace(/[, ]/g, ""); return n === "" || Number.isNaN(Number(n)) ? null : Number(n); };
const str = (f: FormData, k: string) => String(f.get(k) ?? "");
const CountryOptions = ({ none = "Pick a country" }: { none?: string }) => <><option value="">{none}</option>{COUNTRIES.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}</>;

export function DetailsForm({ p, after, button = "Save details", short }: { p: Profile; after?: () => void; button?: string; short?: boolean }) {
  const { act, busy } = useAct(), [dirty, setDirty] = useState(false), [auth, setAuth] = useState(p.work_authorization);
  useUnsaved(dirty);
  const save = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const v: RpcInput<"profile.save"> = { full_name: str(f, "full_name"), contact_email: str(f, "contact_email"), phone: str(f, "phone"), country: str(f, "country") || null, city: str(f, "city"), headline: str(f, "headline"), linkedin_url: str(f, "linkedin_url"), github_url: str(f, "github_url"),
      ...(short ? {} : { summary: str(f, "summary"), portfolio_url: str(f, "portfolio_url"), notice_period_days: num(f.get("notice_period_days")), available_from: str(f, "available_from") || null, work_authorization: auth }) };
    void act(() => rpc("profile.save", v), { done: after ? undefined : "Details saved", then: () => { setDirty(false); after?.(); } });
  };
  return (
    <form onSubmit={save} onChange={() => setDirty(true)} className="grid gap-x-6 gap-y-5 sm:grid-cols-6">
      <Field id="full_name" label="Full name" className="sm:col-span-3"><Input id="full_name" name="full_name" defaultValue={p.full_name} autoComplete="name" required maxLength={200} /></Field>
      <Field id="contact_email" label="Email for employers" className="sm:col-span-3"><Input id="contact_email" name="contact_email" type="email" defaultValue={p.contact_email ?? ""} autoComplete="email" /></Field>
      <Field id="headline" label="What you do, in a few words" className="sm:col-span-6"><Input id="headline" name="headline" defaultValue={p.headline ?? ""} maxLength={160} placeholder="Backend developer who likes payments" /></Field>
      <Field id="city" label="City" className="sm:col-span-2"><Input id="city" name="city" defaultValue={p.city ?? ""} autoComplete="address-level2" maxLength={100} /></Field>
      <Field id="country" label="Country" className="sm:col-span-2"><Select id="country" name="country" defaultValue={p.country ?? ""} autoComplete="country"><CountryOptions /></Select></Field>
      <Field id="phone" label="Phone" className="sm:col-span-2"><Input id="phone" name="phone" type="tel" defaultValue={p.phone ?? ""} autoComplete="tel" maxLength={40} /></Field>
      <Field id="linkedin_url" label="LinkedIn" className="sm:col-span-3"><Input id="linkedin_url" name="linkedin_url" defaultValue={p.linkedin_url ?? ""} placeholder="linkedin.com/in/you" inputMode="url" /></Field>
      <Field id="github_url" label="GitHub" className="sm:col-span-3"><Input id="github_url" name="github_url" defaultValue={p.github_url ?? ""} placeholder="github.com/you" inputMode="url" /></Field>
      {!short && <>
        <Field id="summary" label="About you" hint="Two or three sentences, in your own words. Resumes start from this." className="sm:col-span-6"><Textarea id="summary" name="summary" rows={4} maxLength={2000} defaultValue={p.summary ?? ""} aria-describedby="summary-hint" /></Field>
        <Field id="portfolio_url" label="Website or portfolio" className="sm:col-span-6"><Input id="portfolio_url" name="portfolio_url" defaultValue={p.portfolio_url ?? ""} inputMode="url" /></Field>
        <Field id="notice_period_days" label="Notice period, in days" className="sm:col-span-3"><Input id="notice_period_days" name="notice_period_days" type="number" min={0} max={365} defaultValue={p.notice_period_days ?? ""} /></Field>
        <Field id="available_from" label="Free to start from" className="sm:col-span-3"><Input id="available_from" name="available_from" type="date" defaultValue={p.available_from ?? ""} /></Field>
        <CountryPicker id="auth" label="Where you can already work" hint="Countries where you don’t need a visa. We never answer visa questions for you unless this says so." value={auth} onChange={(v) => { setAuth(v); setDirty(true); }} className="sm:col-span-6" />
      </>}
      <div className="sm:col-span-6"><Button type="submit" tone="solid" busy={busy}>{button}</Button></div>
    </form>
  );
}
function CountryPicker({ id, label, hint, value, onChange, className }: { id: string; label: string; hint?: string; value: string[]; onChange: (v: string[]) => void; className?: string }) {
  const names = value.map((c) => COUNTRIES.find((x) => x.code === c)?.name ?? c);
  return <Field id={id} label={label} hint={hint} className={className}><Tags id={id} value={names} suggestions={COUNTRIES.map((c) => c.name)} max={60} placeholder="Type a country" onChange={(v) => onChange([...new Set(v.flatMap((n) => COUNTRIES.find((c) => c.name.toLowerCase() === n.toLowerCase())?.code ?? []))])} /></Field>;
}
export function PreferencesForm({ p, after, button = "Save preferences", short }: { p: Preferences; after?: () => void; button?: string; short?: boolean }) {
  const { act, busy } = useAct(), [v, setV] = useState(p), [dirty, setDirty] = useState(false);
  useUnsaved(dirty);
  const set = <K extends keyof Preferences>(k: K, x: Preferences[K]) => { setV((o) => ({ ...o, [k]: x })); setDirty(true); };
  const save = (e: FormEvent) => { e.preventDefault(); void act(() => rpc("preferences.save", v as RpcInput<"preferences.save">), { done: after ? undefined : "Preferences saved", then: () => { setDirty(false); after?.(); } }); };
  return (
    <form onSubmit={save} className="grid gap-6">
      <Field id="roles" label="Roles you want" hint="Press Enter after each one."><Tags id="roles" value={v.roles} onChange={(x) => set("roles", x)} max={15} placeholder="Backend engineer" /></Field>
      <div className="grid gap-6 sm:grid-cols-2"><Field id="cities" label="Cities"><Tags id="cities" value={v.cities} onChange={(x) => set("cities", x)} placeholder="Bengaluru" /></Field><CountryPicker id="countries" label="Countries" value={v.countries} onChange={(x) => set("countries", x)} /></div>
      <Choices legend="How you like to work" options={WORKPLACES} names={LABELS} value={v.workplace_types} onChange={(x) => set("workplace_types", x)} />
      <Choices legend="Kind of job" options={EMPLOYMENTS} names={LABELS} value={v.employment_types} onChange={(x) => set("employment_types", x)} />
      <div className="grid items-end gap-6 sm:grid-cols-3">
        <Field id="level" label="Level"><Select id="level" value={v.experience_level ?? ""} onChange={(e) => set("experience_level", e.target.value || null)}><option value="">Any level</option>{LEVELS.map((l) => <option key={l} value={l}>{LABELS[l]}</option>)}</Select></Field>
        <Field id="salary" label="Minimum a year"><Input id="salary" inputMode="numeric" value={v.salary_min ?? ""} onChange={(e) => set("salary_min", num(e.target.value))} /></Field>
        <Field id="currency" label="Currency"><Select id="currency" value={v.salary_currency} onChange={(e) => set("salary_currency", e.target.value)}>{CURRENCIES.map((c) => <option key={c}>{c}</option>)}</Select></Field>
      </div>
      {!short && <>
        <div className="grid gap-6 sm:grid-cols-2"><Field id="industries" label="Industries"><Tags id="industries" value={v.industries} onChange={(x) => set("industries", x)} max={15} placeholder="Payments" /></Field><Field id="companies" label="Companies you’d love to join"><Tags id="companies" value={v.companies} onChange={(x) => set("companies", x)} max={50} /></Field></div>
        <div className="grid gap-6 sm:grid-cols-2"><Field id="years" label="Years of experience" hint="Leave this empty and we work it out from the jobs in your proof vault."><Input id="years" type="number" min={0} max={60} step={0.5} value={v.years_experience ?? ""} onChange={(e) => set("years_experience", num(e.target.value))} aria-describedby="years-hint" /></Field><Field id="limit" label="Most emails to send in a day" hint="A few careful ones do better than many."><Input id="limit" type="number" min={0} max={50} value={v.daily_email_limit} onChange={(e) => set("daily_email_limit", num(e.target.value) ?? 0)} aria-describedby="limit-hint" /></Field></div>
        <Check checked={v.startup_friendly} onChange={(e) => set("startup_friendly", e.target.checked)} label="I’m happy to work at a startup" />
      </>}
      <Check checked={v.needs_visa_sponsorship} onChange={(e) => set("needs_visa_sponsorship", e.target.checked)} label="I’d need a visa sponsored" hint="Jobs that say they don’t sponsor are marked as a poor match." />
      <div><Button type="submit" tone="solid" busy={busy}>{button}</Button></div>
    </form>
  );
}
