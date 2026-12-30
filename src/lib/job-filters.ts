import type { JobFilters } from "@/server/services/jobs";
import { countryName } from "./places";
import { CURRENCIES, EMPLOYMENTS, LABELS, LEVELS, WORKPLACES } from "./profile";

export type Params = Record<string, string | string[] | undefined>;
export const JOB_STATUSES = ["verified", "likely_genuine", "needs_review", "unverified", "expired", "closed", "suspicious"];
export const STATUS_NAMES: Record<string, string> = { verified: "Verified", likely_genuine: "Likely genuine", needs_review: "Needs review", unverified: "Unverified", expired: "Expired", closed: "Closed", suspicious: "Suspicious" };
export const SORTS = { best: "Best for your search", newest: "Newest first", match: "How well you match" } as const;

/** Whatever is in the address bar, only sensible values come out. */
export function readFilters(p: Params): JobFilters {
  const one = (k: string, max = 120) => { const v = p[k], s = (Array.isArray(v) ? v[0] : v)?.trim().slice(0, max); return s || undefined; };
  const some = (k: string, allowed: readonly string[]) => { const v = (one(k, 300) ?? "").split(",").filter((x) => allowed.includes(x)); return v.length ? v : undefined; };
  const num = (k: string, lo: number, hi: number) => { const n = Number(one(k)); return Number.isFinite(n) && n >= lo && n <= hi ? Math.floor(n) : undefined; };
  const country = one("country"), sort = one("sort"), currency = one("currency");
  return {
    q: one("q", 200), company: one("company"), country: country && /^[A-Z]{2}$/.test(country) ? country : undefined, city: one("city"), industry: one("industry"), source: one("source", 30),
    workplace: some("workplace", WORKPLACES), employment: some("employment", EMPLOYMENTS), level: some("level", LEVELS), status: some("status", JOB_STATUSES),
    salaryMin: num("salary", 1, 1e10), salaryCurrency: currency && (CURRENCIES as readonly string[]).includes(currency) ? currency : undefined, days: num("days", 1, 365),
    saved: one("saved") === "1" || undefined, sort: sort && sort in SORTS ? (sort as keyof typeof SORTS) : undefined, page: num("page", 1, 5000),
  };
}
export function writeFilters(f: JobFilters): string {
  const q = new URLSearchParams();
  const put = (k: string, v: string | number | string[] | undefined) => { const s = Array.isArray(v) ? v.join(",") : v; if (s !== undefined && s !== "") q.set(k, String(s)); };
  put("q", f.q); put("country", f.country); put("city", f.city); put("company", f.company); put("industry", f.industry); put("source", f.source);
  put("workplace", f.workplace); put("employment", f.employment); put("level", f.level); put("status", f.status);
  if (f.salaryMin) { put("salary", f.salaryMin); put("currency", f.salaryCurrency ?? "INR"); }
  put("days", f.days); if (f.saved) q.set("saved", "1"); put("sort", f.sort); if (f.page && f.page > 1) put("page", f.page);
  return q.toString();
}
export const DAYS: [number | undefined, string][] = [[undefined, "at any time"], [1, "since yesterday"], [7, "in the last week"], [30, "in the last month"], [90, "in the last 3 months"]];
/** Filters beyond the ones in the sentence, in words, each with the search that drops it. */
export function extraFilters(f: JobFilters): { text: string; without: JobFilters }[] {
  const out: { text: string; without: JobFilters }[] = [], base = { ...f, page: undefined };
  const add = (text: string, drop: Partial<JobFilters>) => out.push({ text, without: { ...base, ...drop } });
  if (f.city) add(`In ${f.city}`, { city: undefined });
  if (f.company) add(`At ${f.company}`, { company: undefined });
  if (f.industry) add(f.industry, { industry: undefined });
  for (const k of ["workplace", "employment", "level"] as const) for (const v of f[k] ?? []) add(LABELS[v]!, { [k]: f[k]!.filter((x) => x !== v) });
  for (const v of f.status ?? []) add(STATUS_NAMES[v]!, { status: f.status!.filter((x) => x !== v) });
  if (f.salaryMin) add(`Pays ${f.salaryCurrency ?? "INR"} ${f.salaryMin.toLocaleString("en-IN")} or more`, { salaryMin: undefined, salaryCurrency: undefined });
  if (f.source) add(`From ${f.source}`, { source: undefined });
  return out;
}
export const whereText = (j: { city: string | null; country: string | null; location: string | null; workplace_type: string | null }) => {
  const place = j.city ? [j.city, countryName(j.country)].filter(Boolean).join(", ") : (j.location ?? countryName(j.country));
  return j.workplace_type === "remote" ? (place && !/remote/i.test(place) ? `Remote, ${place}` : "Remote") : j.workplace_type === "hybrid" && place ? `${place}, hybrid` : place;
};
