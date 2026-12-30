import { Facts, Heading, Masthead, Note, Pane } from "@/components/ui";
import { When } from "@/components/when";
import { dollars, formatDate, money, plural } from "@/lib/format";
import { requireViewer } from "@/server/auth";
import { billingOverview } from "@/server/services/billing";
import { Budget, CancelPlan, Subscribe } from "./controls";

export const metadata = { title: "Plan and budget" };
const CREDIT = { application_packs: "Application packs", emails: "Emails", contact_lookups: "Contact lookups", ai_documents: "Documents with Claude" };
const PAID: Record<string, string> = { captured: "Paid", authorized: "Being processed", failed: "Failed", refunded: "Refunded", created: "Started" };
const KIND: Record<string, string> = { refund: "given back", grant: "added" };
export default async function Billing() {
  const v = await requireViewer(), b = await billingOverview(v.userId), plan = b.plans.find((p) => p.id === b.current.plan_id), sub = b.subscription, live = sub && ["active", "authenticated", "pending", "halted"].includes(sub.status), others = b.plans.filter((p) => p.active && p.price_minor > 0 && p.id !== b.current.plan_id), spent = b.spend.reduce((n, s) => n + s.cost, 0), out = b.credits.filter((c) => c.remaining <= 0);
  const ends = sub?.current_end ?? b.current.period_end;
  return (
    <>
      <Masthead title={`You’re on ${plan?.name ?? "the free plan"}.`}>{sub?.cancel_at_period_end && live ? <>It won’t renew. You keep it until <When at={ends} as="date" />.</> : <>{plan?.price_minor ? <>{money(plan.price_minor, plan.currency)} a month, renewing <When at={ends} as="date" />.</> : <>Your allowance fills up again <When at={b.current.period_end} as="date" />.</>}</>}</Masthead>
      {sub && ["pending", "halted"].includes(sub.status) && <Note tone="alarm" role="alert" className="mb-8 max-w-3xl">Your last payment didn’t go through. Razorpay has emailed you a link to update how you pay.</Note>}
      <div className="grid items-start gap-x-14 gap-y-12 lg:grid-cols-12">
        <div className="grid min-w-0 gap-12 lg:col-span-7">
          <Pane><Heading>Left this month</Heading><ul className="grid gap-5">{b.credits.map((c) => { const all = Math.max(c.allowance, c.remaining, 1); return (
            <li key={c.bucket}><div className="flex items-baseline justify-between gap-4"><span>{CREDIT[c.bucket]}</span><span className="tnum"><span className="title-sm">{c.remaining}</span><span className="text-soft"> of {c.allowance}</span></span></div><div className="mt-1.5 h-2 overflow-hidden rounded-full bg-wash" aria-hidden="true"><div className="h-full rounded-full bg-accent" style={{ width: `${(Math.max(0, c.remaining) / all) * 100}%` }} /></div></li>
          ); })}</ul>{out.length > 0 && <Note tone="gold" className="mt-6">You’ve used all your {out.map((c) => CREDIT[c.bucket].toLowerCase()).join(" and ")} until <When at={b.current.period_end} as="date" />.</Note>}<p className="small mt-6 text-soft">If a job turns out to be fake or already closed, you get its application pack back.</p></Pane>
          <section><Heading>What it cost to run</Heading><p className="max-w-prose text-soft">Claude and the email finders charge for each request. This month yours came to <span className="font-semibold text-ink">{dollars(spent)}</span>. It’s included in your plan. When it reaches your limit, we stop using them until next month.</p>
            {b.spend.length > 0 && <ul className="my-5 divide-y border-y">{b.spend.map((s) => <li key={s.provider} className="flex flex-wrap justify-between gap-x-6 py-3"><span>{s.name}<span className="text-soft">, {plural(s.calls, "request")}{s.failed > 0 && `, ${s.failed} failed`}</span></span><span className="tnum">{dollars(s.cost)}</span></li>)}</ul>}<div className="mt-5"><Budget key={b.limit} dollars={b.limit / 1e6} /></div></section>
          <section><Heading>Credits used and given back</Heading>{b.log.length ? <ul className="scroll-quiet max-h-96 divide-y overflow-y-auto border-y" tabIndex={0} aria-label="Credit history">{b.log.map((l) => <li key={l.id} className="grid grid-cols-[3rem_minmax(0,1fr)] gap-x-3 py-3"><span className="tnum font-semibold">{l.delta > 0 ? `+${l.delta}` : `−${Math.abs(l.delta)}`}</span><span>{l.reason}<span className="small block text-soft">{CREDIT[l.bucket]}{KIND[l.kind] && `, ${KIND[l.kind]}`}, <When at={l.created_at} as="time" /></span></span></li>)}</ul> : <p className="text-soft">Nothing used yet.</p>}</section>
        </div>
        <div className="grid gap-10 lg:col-span-5 lg:-mt-24">
          {!live && others.map((p) => <Pane key={p.id} level="deep" className="grid gap-5 lg:p-9"><div><h2 className="title">{p.name}</h2><p className="display-1 mt-2">{money(p.price_minor, p.currency)}</p><p className="text-soft">a month</p></div><p>{p.description}</p><Facts rows={b.credits.map((c) => [CREDIT[c.bucket], <span key="n" className="tnum">{p.allowances[c.bucket]}{p.allowances[c.bucket] > c.allowance && <span className="text-soft">, you have {c.allowance} now</span>}</span>])} />
            <div className="grid gap-2"><div><Subscribe planId={p.id} name={p.name} email={v.email} ready={b.checkoutReady && !!p.razorpay_plan_id} /></div><p className="small text-soft">{b.checkoutReady && p.razorpay_plan_id ? "You pay in Razorpay’s own window. We never see your card. Cancel whenever you like." : "Payments aren’t switched on for this site yet."}</p></div></Pane>)}
          {live && sub && <Pane level="glass-strong"><Heading>{b.plans.find((p) => p.id === sub.plan_id)?.name ?? "Your plan"}</Heading><p>{plan?.description}</p>{!sub.cancel_at_period_end && <div className="mt-5 -ml-3.5"><CancelPlan until={formatDate(ends, "date", { timeZone: "UTC" })} /></div>}</Pane>}
          <Pane><Heading>Payments</Heading>{b.payments.length ? <ul className="divide-y">{b.payments.map((p) => <li key={p.id} className="flex flex-wrap items-baseline justify-between gap-x-5 py-3"><span><When at={p.created_at} as="date" /><span className="small block text-soft [overflow-wrap:anywhere]">{p.provider_payment_id}</span></span><span className="text-right"><span className="tnum font-semibold">{money(p.amount_minor, p.currency)}</span><span className={p.status === "failed" ? "small block text-alarm" : "small block text-soft"}>{PAID[p.status] ?? p.status}</span></span></li>)}</ul> : <p className="text-soft">No payments yet.</p>}</Pane>
        </div>
      </div>
    </>
  );
}
