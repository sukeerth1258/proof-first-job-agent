import { Heading, Masthead, Note, Pane } from "@/components/ui";
import { STATE } from "@/components/status";
import { When } from "@/components/when";
import { counted, money } from "@/lib/format";
import { requireAdmin } from "@/server/auth";
import { payments, subscriptions } from "@/server/services/admin";
import { listPlans } from "@/server/services/billing";
import { missingCredentials } from "@/server/env";
import { EditPlan } from "../controls";

export const metadata = { title: "Plans and payments" };
const SUB: Record<string, string> = { active: "Active", authenticated: "Starting", created: "Checkout opened", pending: "Payment retrying", halted: "Payment failed", cancelled: "Cancelled", completed: "Finished", expired: "Expired" };
const PAID: Record<string, string> = { captured: "Paid", authorized: "Being processed", failed: "Failed", refunded: "Refunded", created: "Started" };
export default async function Money() {
  await requireAdmin();
  const [plans, subs, paid] = await Promise.all([listPlans(), subscriptions(), payments()]), missing = missingCredentials("razorpay"), active = subs.filter((s) => s.status === "active").length;
  return (
    <>
      <Masthead title={`${counted(active, "active subscription")}.`}>What each plan costs and includes. Changes show on the site straight away.</Masthead>
      {missing.length > 0 && <Note tone="gold" className="mb-8 max-w-3xl">Nobody can pay yet. Add {missing.join(", ")} to the server’s environment to switch Razorpay on.</Note>}
      <div className="grid items-start gap-x-14 gap-y-12 lg:grid-cols-12">
        <div className="grid min-w-0 gap-8 lg:col-span-7">{plans.map((p) => <Pane key={p.id}><div className="mb-5 flex flex-wrap items-baseline justify-between gap-3"><h2 className="title">{p.name}</h2>{!p.active ? <STATE.Chip of="hidden" /> : p.price_minor > 0 && !p.razorpay_plan_id && <STATE.Chip of="unlisted" />}</div><EditPlan plan={{ id: p.id, name: p.name, description: p.description, price: p.price_minor, currency: p.currency, allowances: p.allowances, active: p.active }} /></Pane>)}</div>
        <div className="grid min-w-0 gap-9 lg:col-span-5 lg:-mt-20">
          <Pane level="glass-strong"><Heading>Subscriptions</Heading>{subs.length ? <ul className="scroll-quiet max-h-96 divide-y overflow-y-auto" tabIndex={0} aria-label="Subscriptions">{subs.map((s) => <li key={s.id} className="py-3"><span className="flex flex-wrap justify-between gap-x-4"><span className="[overflow-wrap:anywhere]">{s.email}</span><span className={s.status === "halted" ? "text-alarm" : "text-soft"}>{SUB[s.status] ?? s.status}</span></span>{s.current_end && <span className="small text-soft">{s.cancel_at_period_end ? "Ends" : "Renews"} <When at={s.current_end} as="date" /></span>}</li>)}</ul> : <p className="text-soft">None yet.</p>}</Pane>
          <Pane><Heading>Payments</Heading>{paid.length ? <ul className="scroll-quiet max-h-96 divide-y overflow-y-auto" tabIndex={0} aria-label="Payments">{paid.map((p) => <li key={p.id} className="py-3"><span className="flex flex-wrap justify-between gap-x-4"><span className="[overflow-wrap:anywhere]">{p.email}</span><span className="tnum font-semibold">{money(p.amount_minor, p.currency)}</span></span><span className="small flex flex-wrap justify-between gap-x-4 text-soft"><span><When at={p.created_at} as="date" />, {p.provider_payment_id}</span><span className={p.status === "failed" ? "text-alarm" : undefined}>{PAID[p.status] ?? p.status}</span></span></li>)}</ul> : <p className="text-soft">None yet.</p>}</Pane>
        </div>
      </div>
    </>
  );
}
