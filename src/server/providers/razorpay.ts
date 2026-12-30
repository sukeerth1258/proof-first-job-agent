import "server-only";
import { hmac, safeEqual } from "../crypto";
import { env, missingCredentials } from "../env";
import { notConfigured } from "../errors";
import { api } from "../net/api";

/** What billing needs from any payment company. Razorpay is the one implemented. */
export interface PaymentProvider {
  id: string;
  createPlan(p: { name: string; amountMinor: number; currency: string }): Promise<string>;
  createSubscription(p: { planId: string; userId: string }): Promise<{ id: string; status: string }>;
  fetchSubscription(id: string): Promise<ProviderSubscription>;
  cancelSubscription(id: string, atPeriodEnd: boolean): Promise<ProviderSubscription>;
  verifyCheckout(p: { paymentId: string; subscriptionId: string; signature: string }): boolean;
  verifyWebhook(raw: string, signature: string): boolean;
}
export interface ProviderSubscription { id: string; status: string; plan_id: string; current_start: number | null; current_end: number | null }

function call<T>(path: string, body?: unknown) {
  const missing = missingCredentials("razorpay");
  if (missing.length) throw notConfigured("Razorpay", missing);
  return api<T>("Razorpay", `https://api.razorpay.com/v1/${path}`, {
    method: body ? "POST" : "GET", body: body ? JSON.stringify(body) : undefined,
    headers: { authorization: `Basic ${Buffer.from(`${env().RAZORPAY_KEY_ID}:${env().RAZORPAY_KEY_SECRET}`).toString("base64")}`, "content-type": "application/json" },
  }).then((r) => r.data);
}
export const razorpay: PaymentProvider = {
  id: "razorpay",
  createPlan: async (p) => (await call<{ id: string }>("plans", { period: "monthly", interval: 1, item: { name: p.name, amount: p.amountMinor, currency: p.currency } })).id,
  // Razorpay needs an end date; ten years of monthly cycles stands in for "until cancelled".
  createSubscription: (p) => call("subscriptions", { plan_id: p.planId, total_count: 120, customer_notify: 1, notes: { user_id: p.userId } }),
  fetchSubscription: (id) => call(`subscriptions/${encodeURIComponent(id)}`),
  cancelSubscription: (id, end) => call(`subscriptions/${encodeURIComponent(id)}/cancel`, { cancel_at_cycle_end: end ? 1 : 0 }),
  verifyCheckout: (p) => safeEqual(hmac(`${p.paymentId}|${p.subscriptionId}`, env().RAZORPAY_KEY_SECRET ?? ""), p.signature) && !!env().RAZORPAY_KEY_SECRET,
  verifyWebhook: (raw, sig) => !!env().RAZORPAY_WEBHOOK_SECRET && safeEqual(hmac(raw, env().RAZORPAY_WEBHOOK_SECRET!), sig),
};
