import "server-only";
import { sha256 } from "../crypto";
import { asUser, db, transaction } from "../db";
import { env, isConfigured, missingCredentials } from "../env";
import { AppError, badRequest, conflict, notConfigured, notFound } from "../errors";
import { audit, notify, type Bucket } from "../ops";
import { razorpay as provider, type ProviderSubscription } from "../providers/razorpay";
import { json, sql } from "../sql";

export interface Plan { id: string; name: string; description: string; price_minor: number; currency: string; allowances: Record<Bucket, number>; razorpay_plan_id: string | null; active: boolean }
export const listPlans = () => db.all<Plan>(sql`select id, name, description, price_minor, currency, allowances, razorpay_plan_id, active from plans order by sort`);
export interface Balance { bucket: Bucket; allowance: number; used: number; remaining: number }
export const balances = (userId: string) => db.all<Balance>(sql`select bucket, allowance, used, remaining from credit_balance(${userId}::uuid)`);

export async function billingOverview(userId: string) {
  const [plans, credits, current, rows, spend] = await Promise.all([
    listPlans(), balances(userId), db.one<{ plan_id: string; period_start: string; period_end: string }>(sql`select plan_id, period_start, period_end from current_plan(${userId}::uuid)`),
    asUser(userId, async (t) => ({
      subscription: await t.one<{ id: string; plan_id: string; status: string; current_end: string | null; cancel_at_period_end: boolean }>(sql`select id, plan_id, status, current_end, cancel_at_period_end from subscriptions where status in ('created','authenticated','active','pending','halted') or current_end > now() order by status = 'created', created_at desc limit 1`),
      payments: await t.all<{ id: string; provider_payment_id: string; amount_minor: number; currency: string; status: string; created_at: string }>(sql`select id, provider_payment_id, amount_minor, currency, status, created_at from payments order by created_at desc limit 50`),
      log: await t.all<{ id: string; bucket: Bucket; delta: number; kind: string; reason: string; created_at: string }>(sql`select id, bucket, delta, kind, reason, created_at from credit_log order by created_at desc limit 60`),
      limit: (await t.one<{ n: number }>(sql`select monthly_limit_micros as n from budgets`))!.n,
    })),
    db.all<{ provider: string; name: string; cost: number; calls: number; failed: number }>(sql`select u.provider, coalesce(p.name, u.provider) as name, sum(u.cost_micros)::bigint as cost, count(*)::int as calls, count(*) filter (where u.status = 'failed')::int as failed from provider_usage u left join provider_configs p on p.id = u.provider
      where u.user_id = ${userId} and u.created_at >= date_trunc('month', now(), 'UTC') group by 1, 2 order by 3 desc`),
  ]);
  return { plans: plans.filter((p) => p.active), credits, current: current!, ...rows, spend, checkoutReady: isConfigured("razorpay") };
}
export const setBudget = (userId: string, micros: number) => db.all(sql`update budgets set monthly_limit_micros = ${micros}::bigint where user_id = ${userId}`);

export async function startCheckout(userId: string, planId: string) {
  const missing = missingCredentials("razorpay");
  if (missing.length) throw notConfigured("Razorpay", missing);
  const plan = await db.one<Plan>(sql`select * from plans where id = ${planId} and active and price_minor > 0`);
  if (!plan) throw notFound("That plan");
  if (!plan.razorpay_plan_id) throw new AppError(503, "plan_not_ready", "This plan hasn't been set up with Razorpay yet. An administrator can do that on the Plans page.");
  if (await db.one(sql`select 1 from subscriptions where user_id = ${userId} and status in ('active','authenticated','pending') and not cancel_at_period_end`)) throw conflict("already_subscribed", "You already have an active plan.");
  const s = await provider.createSubscription({ planId: plan.razorpay_plan_id, userId });
  await db.all(sql`insert into subscriptions (user_id, plan_id, status, razorpay_subscription_id) values (${userId}, ${planId}, 'created', ${s.id})`);
  await audit("user", "billing.checkout_started", { userId, detail: { planId, subscription: s.id } });
  return { subscriptionId: s.id, keyId: env().RAZORPAY_KEY_ID!, planName: plan.name, amount: plan.price_minor, currency: plan.currency };
}
const STATUSES = ["created", "authenticated", "active", "pending", "halted", "cancelled", "completed", "expired"];
async function applySubscription(s: ProviderSubscription) {
  if (!STATUSES.includes(s.status)) return null;
  const at = (n: number | null) => (n ? new Date(n * 1000) : null);
  return db.one<{ id: string; user_id: string; status: string }>(sql`update subscriptions set status = ${s.status}, current_start = coalesce(${at(s.current_start)}, current_start), current_end = coalesce(${at(s.current_end)}, current_end) where razorpay_subscription_id = ${s.id} returning id, user_id, status`);
}
/** The browser's word isn't enough. The signature is checked against our own record, then Razorpay is asked directly. */
export async function confirmCheckout(userId: string, v: { paymentId: string; signature: string; subscriptionId: string }) {
  const s = await db.one<{ razorpay_subscription_id: string }>(sql`select razorpay_subscription_id from subscriptions where razorpay_subscription_id = ${v.subscriptionId} and user_id = ${userId}`);
  if (!s) throw notFound("That subscription");
  if (!provider.verifyCheckout({ paymentId: v.paymentId, subscriptionId: s.razorpay_subscription_id, signature: v.signature })) throw badRequest("We couldn't verify that payment. If you were charged, it will show here once Razorpay confirms it.");
  const r = await applySubscription(await provider.fetchSubscription(s.razorpay_subscription_id));
  return { status: r?.status ?? "created" };
}
export async function cancelPlan(userId: string) {
  const s = await db.one<{ razorpay_subscription_id: string }>(sql`select razorpay_subscription_id from subscriptions where user_id = ${userId} and status in ('active','authenticated','pending','halted') and not cancel_at_period_end order by created_at desc limit 1`);
  if (!s) throw notFound("An active plan");
  await applySubscription(await provider.cancelSubscription(s.razorpay_subscription_id, true));
  await db.all(sql`update subscriptions set cancel_at_period_end = true where razorpay_subscription_id = ${s.razorpay_subscription_id}`);
  await audit("user", "billing.cancelled", { userId });
}
interface WebhookBody { event: string; payload: { subscription?: { entity: ProviderSubscription }; payment?: { entity: { id: string; amount: number; currency: string; status: string } } } }
export async function razorpayWebhook(raw: string, signature: string | null, eventId: string | null) {
  if (!signature || !provider.verifyWebhook(raw, signature)) throw new AppError(400, "bad_signature", "Signature check failed.");
  const b = JSON.parse(raw) as WebhookBody;
  const key = eventId ?? sha256(raw);
  const sub = b.payload.subscription?.entity, pay = b.payload.payment?.entity;
  // Events arrive late, twice and out of order, so the current state is always read from Razorpay.
  if (sub) {
    if (await db.one(sql`select 1 from webhook_events where provider = 'razorpay' and event_id = ${key}`)) return;
    const s = await applySubscription(await provider.fetchSubscription(sub.id));
    if (s && pay) await db.all(sql`insert into payments (user_id, subscription_id, provider_payment_id, amount_minor, currency, status) values (${s.user_id}, ${s.id}, ${pay.id}, ${pay.amount}, ${pay.currency}, ${pay.status}) on conflict (provider_payment_id) do update set status = excluded.status`);
    if (s && ["halted", "pending"].includes(s.status)) await notify(s.user_id, { kind: "billing", title: "Your last payment didn't go through", body: "Update your payment method with Razorpay to keep your plan.", href: "/billing", dedupeKey: `pay:${key}` });
    await audit("system", `billing.${b.event}`, { userId: s?.user_id, detail: { subscription: sub.id, payment: pay?.id } });
  }
  await db.all(sql`insert into webhook_events (provider, event_id, type) values ('razorpay', ${key}, ${b.event}) on conflict do nothing`);
}

/** Prices are data. Razorpay plans can't be edited, so a new price means a new plan there. */
export async function savePlan(adminId: string, id: string, v: { name: string; description: string; priceMinor: number; allowances: Record<Bucket, number>; active: boolean }) {
  const old = await db.one<Plan>(sql`select * from plans where id = ${id}`);
  if (!old) throw notFound("That plan");
  let planId = old.razorpay_plan_id, note: string | null = null;
  if (v.priceMinor > 0 && (v.priceMinor !== old.price_minor || !planId)) {
    if (isConfigured("razorpay")) planId = await provider.createPlan({ name: v.name, amountMinor: v.priceMinor, currency: old.currency });
    else { planId = null; note = "Saved. Checkout stays closed for this plan until Razorpay is connected and you save it again."; }
  }
  await transaction(async (t) => {
    await t.all(sql`update plans set name = ${v.name}, description = ${v.description}, price_minor = ${v.priceMinor}, allowances = ${json(v.allowances)}, active = ${v.active}, razorpay_plan_id = ${planId} where id = ${id}`);
    await audit("admin", "plan.saved", { userId: adminId, subject: ["plan", id], detail: { from: old, to: v } }, t);
  });
  return { note };
}
