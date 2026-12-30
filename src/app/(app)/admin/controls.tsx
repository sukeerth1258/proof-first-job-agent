"use client";
import { Gift, KeyRound, Plus, RefreshCw } from "lucide-react";
import { useState, type FormEvent } from "react";
import { SheetButton } from "@/components/dialog";
import { Hold } from "@/components/hold";
import { useAct } from "@/components/toast";
import { Button, Check, Field, Input, Select, Textarea } from "@/components/ui";
import { plural } from "@/lib/format";
import { rpc } from "@/lib/rpc";

const BUCKETS = { application_packs: "Application packs", emails: "Emails", contact_lookups: "Contact lookups", ai_documents: "Documents with Claude" } as const;
type Bucket = keyof typeof BUCKETS;
const KEYS = Object.keys(BUCKETS) as Bucket[];
const read = (e: FormEvent<HTMLFormElement>) => { e.preventDefault(); const f = new FormData(e.currentTarget); return (k: string) => String(f.get(k) ?? "").trim(); };

export function GiveCredits({ id, name }: { id: string; name: string }) {
  const { act, busy } = useAct();
  return (
    <SheetButton label="Give credits" ariaLabel={`Give credits to ${name}`} size="sm" icon={<Gift size={16} />} title={`Give credits to ${name}`} lead="They’re added on top of this month’s allowance.">
      {(close) => <GrantForm busy={busy} save={(v) => void act(() => rpc("admin.grant", { id, ...v }).then(() => true), { done: "Credits added", then: close })} />}
    </SheetButton>
  );
}
function GrantForm({ busy, save }: { busy: boolean; save: (v: { bucket: Bucket; amount: number; reason: string; key: string }) => void }) {
  // One key for as long as the form is open, so a double press can't add them twice.
  const [key] = useState(() => crypto.randomUUID());
  return (
    <form className="grid gap-5" onSubmit={(e) => { const v = read(e); save({ bucket: v("bucket") as Bucket, amount: Number(v("amount")), reason: v("reason"), key }); }}>
      <Field id="bucket" label="Kind"><Select id="bucket" name="bucket">{KEYS.map((k) => <option key={k} value={k}>{BUCKETS[k]}</option>)}</Select></Field>
      <Field id="amount" label="How many"><Input id="amount" name="amount" type="number" min={1} max={1000} required defaultValue={10} /></Field>
      <Field id="reason" label="Reason" hint="They see this in their credit history."><Input id="reason" name="reason" required maxLength={200} aria-describedby="reason-hint" /></Field>
      <div><Button type="submit" tone="solid" busy={busy}>Add credits</Button></div>
    </form>
  );
}
export function Suspend({ id, name, suspended }: { id: string; name: string; suspended: boolean }) {
  const { act, busy } = useAct();
  if (suspended) return <Button size="sm" busy={busy} onClick={() => void act(() => rpc("admin.userStatus", { id, status: "active" }), { done: `${name} can sign in again` })}>Let <span className="sr-only">{name}</span> back in</Button>;
  return <SheetButton label="Suspend" ariaLabel={`Suspend ${name}`} size="sm" tone="alarm" title={`Suspend ${name}?`} lead="They lose access at once, and nothing of theirs is sent or submitted. Their data stays, and you can let them back in.">{(close) => <Hold alarm label="Hold to suspend" ask={`Suspend ${name}?`} yes="Suspend" onConfirm={() => act(() => rpc("admin.userStatus", { id, status: "suspended" }).then(() => true), { done: `${name} is suspended`, then: close })} />}</SheetButton>;
}
interface Plan { id: string; name: string; description: string; price: number; currency: string; allowances: Record<Bucket, number>; active: boolean }
export function EditPlan({ plan: p }: { plan: Plan }) {
  const { act, busy } = useAct(), free = p.price === 0, at = (k: string) => `${p.id}-${k}`;
  return (
    <form className="grid gap-5" onSubmit={(e) => { const v = read(e); void act(() => rpc("admin.plan", { id: p.id, name: v("name"), description: v("description"), priceMinor: free ? 0 : Math.round(Number(v("price")) * 100), active: free || v("active") === "on", allowances: Object.fromEntries(KEYS.map((k) => [k, Number(v(k))])) as Record<Bucket, number> }), { done: (r) => (r.note ? { state: "partial", title: "Plan saved", detail: r.note } : "Plan saved") }); }}>
      <div className="grid gap-5 sm:grid-cols-2"><Field id={at("name")} label="Name"><Input id={at("name")} name="name" required maxLength={80} defaultValue={p.name} /></Field>{!free && <Field id={at("price")} label={`Price a month (${p.currency})`} hint="People already paying keep their price."><Input id={at("price")} name="price" type="number" min={1} step="0.01" required defaultValue={p.price / 100} /></Field>}</div>
      <Field id={at("d")} label="Description"><Textarea id={at("d")} name="description" rows={2} maxLength={300} defaultValue={p.description} /></Field>
      <fieldset className="min-w-0"><legend className="mb-3 font-semibold">Included each month</legend><div className="grid grid-cols-2 items-end gap-4 sm:grid-cols-4">{KEYS.map((k) => <Field key={k} id={at(k)} label={BUCKETS[k]}><Input id={at(k)} name={k} type="number" min={0} required defaultValue={p.allowances[k]} /></Field>)}</div></fieldset>
      {!free && <Check name="active" defaultChecked={p.active} label="Offer this plan" />}
      <div><Button type="submit" tone="solid" busy={busy}>Save {p.name}</Button></div>
    </form>
  );
}
export function Toggle({ what, id, on, name }: { what: "source" | "board"; id: string; on: boolean; name: string }) {
  const { act, busy } = useAct();
  return <Button size="sm" busy={busy} aria-label={`${on ? "Switch off" : "Switch on"} ${name}`} onClick={() => void act(() => (what === "source" ? rpc("admin.source", { id: id as never, enabled: !on }) : rpc("admin.board", { id, enabled: !on })), { done: `${name} is ${on ? "off" : "on"}` })}>{on ? "Switch off" : "Switch on"}</Button>;
}
export function SyncNow() {
  const { act, busy } = useAct();
  return <Button icon={<RefreshCw size={17} />} busy={busy} onClick={() => void act(() => rpc("admin.sync", {}), { done: () => ({ title: "Checking every board", detail: "Results show up here as each one finishes." }) })}>Check all now</Button>;
}
export function AddBoard() {
  const { act, busy } = useAct();
  return (
    <SheetButton label="Add an employer’s board" tone="solid" icon={<Plus size={17} />} title="Add an employer’s board" lead="We check that the board exists before saving it.">
      {(close) => (
        <form className="grid gap-5" onSubmit={(e) => { const v = read(e); void act(() => rpc("admin.addBoard", { sourceId: v("sourceId") as "greenhouse", token: v("token"), company: v("company"), domain: v("domain").toLowerCase().replace(/^https?:\/\//, "").replace(/\/.*$/, "") || null }), { working: "Looking for the board", done: (r) => `Added, with ${plural(r.found, "vacancy", "vacancies")}`, then: close }); }}>
          <Field id="sourceId" label="Where it’s hosted"><Select id="sourceId" name="sourceId"><option value="greenhouse">Greenhouse</option><option value="lever">Lever</option><option value="ashby">Ashby</option></Select></Field>
          <Field id="token" label="Board name" hint="The part of the address that names the company, as in jobs.lever.co/name."><Input id="token" name="token" required pattern="[\w.\-]{1,100}" aria-describedby="token-hint" /></Field>
          <Field id="company" label="Company"><Input id="company" name="company" required maxLength={200} /></Field>
          <Field id="domain" label="Website (optional)"><Input id="domain" name="domain" placeholder="example.com" /></Field>
          <div><Button type="submit" tone="solid" busy={busy}>Check and add</Button></div>
        </form>
      )}
    </SheetButton>
  );
}
export function EmployerKey() {
  const { act, busy } = useAct();
  return (
    <SheetButton label="Add an employer’s key" size="sm" icon={<KeyRound size={16} />} title="Add an employer’s key" lead="It’s encrypted before it’s stored, and nobody can read it back here.">
      {(close) => (
        <form className="grid gap-5" autoComplete="off" onSubmit={(e) => { const v = read(e); void act(() => rpc("admin.employerKey", { sourceId: v("sourceId") as "lever", board: v("board"), key: v("key"), authorisedBy: v("by") }).then(() => true), { done: "Key stored", then: close }); }}>
          <Field id="k-source" label="Where they hire"><Select id="k-source" name="sourceId"><option value="greenhouse">Greenhouse</option><option value="lever">Lever</option></Select></Field>
          <Field id="k-board" label="Board name"><Input id="k-board" name="board" required maxLength={100} /></Field>
          <Field id="k-key" label="Key"><Input id="k-key" name="key" type="password" autoComplete="off" required maxLength={500} /></Field>
          <Field id="k-by" label="Who gave permission" hint="Their name and role at the company."><Input id="k-by" name="by" required maxLength={200} aria-describedby="k-by-hint" /></Field>
          <div><Button type="submit" tone="solid" busy={busy}>Store the key</Button></div>
        </form>
      )}
    </SheetButton>
  );
}
export function EditProvider({ id, name, enabled, micros, byToken }: { id: string; name: string; enabled: boolean; micros: number; byToken: boolean }) {
  const { act, busy } = useAct();
  return (
    <SheetButton label="Change" ariaLabel={`Change ${name}`} size="sm" title={name} lead={byToken ? "Claude is charged by the length of what it reads and writes, so its cost is worked out for you." : "The cost counts towards each person’s monthly limit."}>
      {(close) => (
        <form className="grid gap-5" onSubmit={(e) => { const v = read(e); void act(() => rpc("admin.provider", { id, enabled: v("on") === "on", costMicros: byToken ? micros : Math.round(Number(v("cost")) * 1e6) }).then(() => true), { done: `${name} saved`, then: close }); }}>
          <Check name="on" defaultChecked={enabled} label={`Use ${name}`} />
          {!byToken && <Field id="cost" label="Cost of one request (US dollars)"><Input id="cost" name="cost" type="number" min={0} max={1000} step="0.000001" required defaultValue={micros / 1e6} /></Field>}
          <div><Button type="submit" tone="solid" busy={busy}>Save</Button></div>
        </form>
      )}
    </SheetButton>
  );
}
export function Retry({ id }: { id: string }) {
  const { act, busy } = useAct();
  return <Button size="sm" busy={busy} onClick={() => void act(() => rpc("admin.retry", { id }), { done: "Queued to run again" })}>Try again</Button>;
}
export function NumberSetting({ id, label, value }: { id: string; label: string; value: number }) {
  const { act, busy } = useAct(), usd = id === "default_monthly_budget_micros", shown = usd ? value / 1e6 : value, [v, setV] = useState(String(shown)), n = Number(v), bad = v.trim() === "" || !(n >= 0) || (!usd && !Number.isInteger(n));
  return (
    <form className="grid gap-2" onSubmit={(e) => { e.preventDefault(); if (!bad) void act(() => rpc("admin.setting", { key: id, value: usd ? Math.round(n * 1e6) : n }), { done: "Saved" }); }}>
      <Field id={id} label={usd ? "Provider spend allowed per new user each month, in US dollars" : id === "approval_undo_seconds" ? "Seconds an approval can be undone before it takes effect" : label} error={bad ? "Enter a number, zero or more." : null}><div className="flex gap-2"><Input id={id} inputMode="decimal" value={v} aria-invalid={bad} onChange={(e) => setV(e.target.value)} className="max-w-32" /><Button type="submit" busy={busy} disabled={bad || n === shown}>Save</Button></div></Field>
    </form>
  );
}
export function StopEveryone({ on }: { on: boolean }) {
  const { act, busy } = useAct(), set = (value: boolean) => act(() => rpc("admin.setting", { key: "emergency_stop", value }).then(() => true), { done: value ? "Everything is stopped" : "Everything is running again" });
  return on ? <Button tone="solid" busy={busy} onClick={() => void set(false)}>Turn back on</Button> : <Hold alarm label="Hold to stop everything" ask="Stop every submission and email, for everyone?" yes="Stop everything" onConfirm={() => set(true)} />;
}
