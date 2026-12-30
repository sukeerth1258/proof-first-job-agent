import "server-only";
import { env, missingCredentials } from "../../env";
import { notConfigured } from "../../errors";
import { api } from "../../net/api";
import type { EmailStatus, FoundEmail, FoundPerson, Pending, VerifyResult } from "./types";

async function call<T>(path: string, params: Record<string, string> = {}, body?: unknown, okStatus: number[] = []) {
  const missing = missingCredentials("hunter");
  if (missing.length) throw notConfigured("Hunter", missing);
  const u = new URL(`https://api.hunter.io/v2/${path}`);
  u.search = new URLSearchParams(params).toString();
  return api<{ data: T; meta?: { results?: number } }>("Hunter", u, {
    timeoutMs: 25_000, okStatus, method: body ? "POST" : "GET", body: body ? JSON.stringify(body) : undefined, headers: { "x-api-key": env().HUNTER_API_KEY!, accept: "application/json", ...(body ? { "content-type": "application/json" } : {}) },
  });
}
const STATUS: Record<string, EmailStatus> = { valid: "valid", accept_all: "accept_all", invalid: "invalid", disposable: "invalid", webmail: "unknown", unknown: "unknown" };
const status = (v: { status?: string | null } | null | undefined): EmailStatus => (v?.status ? STATUS[v.status] ?? "unknown" : "unverified");
interface HunterEmail { value: string; type: string; confidence: number | null; first_name: string | null; last_name: string | null; position: string | null; department: string | null; linkedin: string | null; sources?: { uri: string }[]; verification?: { status: string | null; date: string | null } }
const toPerson = (e: HunterEmail): FoundPerson => ({
  name: [e.first_name, e.last_name].filter(Boolean).join(" "), title: e.position, department: e.department, profileUrl: e.linkedin, published: !!e.sources?.length,
  email: { email: e.value.toLowerCase(), confidence: e.confidence, status: status(e.verification), sourceUrl: e.sources?.[0]?.uri ?? null },
});

/** People at a domain. Personal addresses only: shared inboxes come from the company's own site. */
export async function domainSearch(domain: string, o: { department?: string; seniority?: string } = {}): Promise<{ people: FoundPerson[]; pattern: string | null; acceptAll: boolean }> {
  const { data } = await call<{ pattern: string | null; accept_all?: boolean; emails: HunterEmail[] }>("domain-search", { domain, type: "personal", limit: "25", ...(o.department ? { department: o.department } : {}), ...(o.seniority ? { seniority: o.seniority } : {}) });
  return { pattern: data.data.pattern, acceptAll: !!data.data.accept_all, people: data.data.emails.map(toPerson).filter((p) => p.name.includes(" ")) };
}
export async function findEmail(domain: string, fullName: string): Promise<FoundEmail | null> {
  const { data, status: http } = await call<{ email: string | null; score: number | null; verification?: { status: string | null }; sources?: { uri: string }[] }>("email-finder", { domain, full_name: fullName }, undefined, [404]);
  return http === 404 || !data.data?.email ? null : { email: data.data.email.toLowerCase(), confidence: data.data.score, status: status(data.data.verification), sourceUrl: data.data.sources?.[0]?.uri ?? null };
}
export async function verifyEmail(email: string): Promise<VerifyResult | Pending> {
  // 202 means the check is still running, 222 that the mail server answered oddly.
  const { data, status: http } = await call<{ status: string; score: number; smtp_check: boolean; mx_records: boolean; accept_all: boolean }>("email-verifier", { email }, undefined, [202, 222]);
  if (http !== 200) return { pending: true };
  const d = data.data;
  return { status: (STATUS[d.status] ?? "unknown") as VerifyResult["status"], score: d.score ?? null, detail: { status: d.status, smtp_check: d.smtp_check, mx_records: d.mx_records, accept_all: d.accept_all } };
}
export async function domainFinder(company: string): Promise<string | null> {
  const { data, status: http } = await call<{ domain?: string | null }>("domain-finder", { company }, undefined, [404]);
  return http === 404 ? null : data.data?.domain ?? null;
}
export async function discover(query: string): Promise<{ domain: string; name: string }[]> {
  const { data } = await call<{ domain: string; organization: string }[]>("discover", {}, { query });
  return data.data.map((c) => ({ domain: c.domain, name: c.organization }));
}
/** Searches several companies at once. Addresses stay hidden until each is revealed, which is when Hunter charges. */
export async function multiDomainSearch(domains: string[], department?: string): Promise<FoundPerson[]> {
  const { data } = await call<{ emails?: HunterEmail[] } | HunterEmail[]>("multi-domain-search", {}, { domains: domains.slice(0, 25), ...(department ? { department } : {}) });
  return (Array.isArray(data.data) ? data.data : data.data.emails ?? []).filter((e) => e.value?.includes("@")).map(toPerson);
}
