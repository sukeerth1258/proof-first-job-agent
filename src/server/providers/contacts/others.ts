import "server-only";
import { env, missingCredentials } from "../../env";
import { notConfigured, ProviderError } from "../../errors";
import { api } from "../../net/api";
import type { FoundEmail, Pending, VerifyResult } from "./types";

export async function apolloFind(domain: string, fullName: string): Promise<FoundEmail | null> {
  const missing = missingCredentials("apollo");
  if (missing.length) throw notConfigured("Apollo", missing);
  const { data } = await api<{ person: { email: string | null; email_status: string | null } | null }>("Apollo", "https://api.apollo.io/api/v1/people/match", {
    method: "POST", headers: { "x-api-key": env().APOLLO_API_KEY!, "content-type": "application/json", accept: "application/json" },
    // Work addresses only.
    body: JSON.stringify({ name: fullName, domain, reveal_personal_emails: false, reveal_phone_number: false }),
  });
  const p = data.person;
  if (!p?.email?.includes("@") || p.email.includes("email_not_unlocked")) return null;
  return { email: p.email.toLowerCase(), confidence: null, status: p.email_status === "verified" ? "valid" : "unverified", sourceUrl: null };
}

let token: { value: string; until: number } | undefined;
async function snov<T>(path: string, form?: Record<string, string | string[]>): Promise<T> {
  const missing = missingCredentials("snov");
  if (missing.length) throw notConfigured("Snov.io", missing);
  if (!token || token.until < Date.now()) {
    const { data } = await api<{ access_token: string; expires_in: number }>("Snov.io", "https://api.snov.io/v1/oauth/access_token", {
      method: "POST", body: new URLSearchParams({ grant_type: "client_credentials", client_id: env().SNOV_CLIENT_ID!, client_secret: env().SNOV_CLIENT_SECRET! }),
    });
    token = { value: data.access_token, until: Date.now() + (data.expires_in - 60) * 1000 };
  }
  const body = form && new URLSearchParams(Object.entries(form).flatMap(([k, v]) => (Array.isArray(v) ? v.map((x) => [k, x]) : [[k, v]])) as [string, string][]);
  return (await api<T>("Snov.io", `https://api.snov.io${path}`, { method: form ? "POST" : "GET", body, headers: { authorization: `Bearer ${token.value}` } })).data;
}
/** Snov runs checks as tasks: start one, then ask for the result until it's ready. */
async function task<T extends { status: string }>(start: string, form: Record<string, string | string[]>): Promise<T | Pending> {
  const s = await snov<{ data?: { task_hash?: string }; meta?: { task_hash?: string } }>(start + "/start", form);
  const hash = s.data?.task_hash ?? s.meta?.task_hash;
  if (!hash) throw new ProviderError("Snov.io", "Snov.io didn't start the check.", true);
  for (let i = 0; i < 8; i++) {
    await new Promise((r) => setTimeout(r, 1500));
    const r = await snov<T>(`${start}/result?task_hash=${encodeURIComponent(hash)}`);
    if (r.status === "completed") return r;
  }
  return { pending: true };
}
interface SmtpResult { smtp_status: string; is_valid_format?: boolean; is_disposable?: boolean; unknown_status_reason?: string }
const verdict = (r: SmtpResult): VerifyResult["status"] =>
  r.is_disposable || r.smtp_status === "not_valid" ? "invalid" : r.smtp_status === "valid" ? "valid" : /catch/i.test(r.unknown_status_reason ?? "") ? "accept_all" : "unknown";

export async function snovFind(domain: string, fullName: string): Promise<FoundEmail | null> {
  const [first, ...rest] = fullName.split(" ");
  const r = await task<{ status: string; data: { result?: { email: string; smtp_status: string; unknown_status_reason?: string }[] }[] }>("/v2/emails-by-domain-by-name", { "rows[0][first_name]": first!, "rows[0][last_name]": rest.join(" "), "rows[0][domain]": domain });
  if ("pending" in r) return null;
  const hit = r.data?.[0]?.result?.[0];
  return hit?.email ? { email: hit.email.toLowerCase(), confidence: null, status: verdict(hit), sourceUrl: null } : null;
}
export async function snovVerify(email: string): Promise<VerifyResult | Pending> {
  const r = await task<{ status: string; data: { result: SmtpResult }[] }>("/v2/email-verification", { "emails[]": [email] });
  if ("pending" in r) return r;
  const v = r.data[0]?.result;
  if (!v) throw new ProviderError("Snov.io", "Snov.io returned no result.", true);
  return { status: verdict(v), score: null, detail: { ...v } };
}
