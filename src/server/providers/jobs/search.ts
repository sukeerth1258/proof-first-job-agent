import "server-only";
import { inferEmployment, inferLevel, inferWorkplace, type Period } from "@/lib/jobs";
import { countryName, parsePlace } from "@/lib/places";
import { decodeEntities, domainOf, htmlToText, normalise, tidy } from "@/lib/text";
import { env, missingCredentials } from "../../env";
import { notConfigured } from "../../errors";
import { api } from "../../net/api";
import type { JobQuery, SearchSource } from "./types";

/** These two return everything they have, so we search what they return. */
function relevant(q: JobQuery, title: string, rest: string): boolean {
  const words = normalise(q.text).split(" ").filter((w) => w.length > 1);
  if (!words.length) return true;
  const t = normalise(title), all = `${t} ${normalise(rest)}`;
  return words.every((w) => all.includes(w)) && words.some((w) => t.includes(w));
}

interface RemotiveJob { id: number; url: string; title: string; company_name: string; category: string; tags: string[]; job_type: string; publication_date: string; candidate_required_location: string; salary: string; description: string }
export const remotive: SearchSource = {
  id: "remotive",
  async search(q) {
    const u = new URL("https://remotive.com/api/remote-jobs");
    if (q.text) u.searchParams.set("search", q.text);
    u.searchParams.set("limit", "100");
    const { data } = await api<{ jobs: RemotiveJob[]; "total-job-count"?: number }>("Remotive", u);
    return {
      jobs: data.jobs.filter((j) => relevant(q, j.title, `${j.category} ${j.tags.join(" ")}`)).map((j) => ({
        externalId: String(j.id), companyName: tidy(j.company_name), title: tidy(decodeEntities(j.title)), description: htmlToText(j.description), department: j.category,
        location: j.candidate_required_location || "Remote", ...parsePlace(j.candidate_required_location), workplace: "remote" as const,
        employment: inferEmployment(j.job_type), level: inferLevel(j.title), tags: j.tags.slice(0, 20), url: j.url, applyUrl: j.url, postedAt: new Date(`${j.publication_date}Z`).toISOString(),
      })),
    };
  },
};

interface ArbeitJob { slug: string; company_name: string; title: string; description: string; remote: boolean; url: string; tags: string[]; job_types: string[]; location: string; created_at: number }
export const arbeitnow: SearchSource = {
  id: "arbeitnow",
  async search(q) {
    const { data } = await api<{ data: ArbeitJob[]; links?: { next?: string | null } }>("Arbeitnow", "https://www.arbeitnow.com/api/job-board-api");
    return {
      partial: data.links?.next ? "Only its newest page of listings was searched." : undefined,
      jobs: data.data.filter((j) => relevant(q, j.title, j.tags.join(" "))).map((j) => {
        const place = parsePlace(j.location);
        return {
          externalId: j.slug, companyName: tidy(j.company_name), title: tidy(decodeEntities(j.title)), description: htmlToText(j.description), location: j.location, ...place,
          workplace: j.remote ? ("remote" as const) : inferWorkplace(j.title, j.location), employment: inferEmployment(j.job_types.join(" "), j.title), level: inferLevel(j.title),
          tags: j.tags.slice(0, 20), url: j.url, applyUrl: j.url, postedAt: new Date(j.created_at * 1000).toISOString(),
        };
      }),
    };
  },
};

export const ADZUNA_COUNTRIES = ["AT", "AU", "BE", "BR", "CA", "CH", "DE", "ES", "FR", "GB", "IN", "IT", "MX", "NL", "NZ", "PL", "SG", "US", "ZA"];
const ADZUNA_CURRENCY: Record<string, string> = { AT: "EUR", AU: "AUD", BE: "EUR", BR: "BRL", CA: "CAD", CH: "CHF", DE: "EUR", ES: "EUR", FR: "EUR", GB: "GBP", IN: "INR", IT: "EUR", MX: "MXN", NL: "EUR", NZ: "NZD", PL: "PLN", SG: "SGD", US: "USD", ZA: "ZAR" };
interface AdzunaJob { id: string; title: string; description: string; created: string; redirect_url: string; salary_min?: number; salary_max?: number; salary_is_predicted?: string | number; contract_time?: string; contract_type?: string; company?: { display_name?: string }; location?: { display_name?: string; area?: string[] }; category?: { label?: string } }
export const adzuna: SearchSource = {
  id: "adzuna",
  async search(q) {
    const missing = missingCredentials("adzuna");
    if (missing.length) throw notConfigured("Adzuna", missing);
    const country = q.country ?? "IN";
    if (!ADZUNA_COUNTRIES.includes(country)) return { jobs: [], partial: `Adzuna doesn't cover ${countryName(country)}.` };
    const u = new URL(`https://api.adzuna.com/v1/api/jobs/${country.toLowerCase()}/search/1`);
    u.searchParams.set("app_id", env().ADZUNA_APP_ID!);
    u.searchParams.set("app_key", env().ADZUNA_APP_KEY!);
    u.searchParams.set("results_per_page", "50");
    if (q.text) u.searchParams.set("what", q.text);
    if (q.city) u.searchParams.set("where", q.city);
    if (q.maxDaysOld) u.searchParams.set("max_days_old", String(q.maxDaysOld));
    if (q.salaryMin) u.searchParams.set("salary_min", String(q.salaryMin));
    if (q.employment === "full_time") u.searchParams.set("full_time", "1");
    const { data } = await api<{ count: number; results: AdzunaJob[] }>("Adzuna", u, { headers: { accept: "application/json" } });
    return {
      partial: data.count > 50 ? `Showing the first 50 of ${data.count.toLocaleString("en")} results.` : undefined,
      jobs: data.results.map((j) => ({
        externalId: String(j.id), companyName: j.company?.display_name ?? "", title: htmlToText(j.title), description: htmlToText(j.description), department: j.category?.label ?? null,
        location: j.location?.display_name ?? null, country, city: j.location?.area?.at(-1) ?? null, workplace: inferWorkplace(j.title, j.description),
        employment: inferEmployment(j.contract_time, j.contract_type, j.title), level: inferLevel(j.title), salaryMin: j.salary_min ? Math.round(j.salary_min) : null, salaryMax: j.salary_max ? Math.round(j.salary_max) : null,
        salaryCurrency: j.salary_min ? ADZUNA_CURRENCY[country] : null, salaryPeriod: j.salary_min ? ("year" as const) : null, salaryEstimated: String(j.salary_is_predicted) === "1",
        url: j.redirect_url, applyUrl: j.redirect_url, postedAt: j.created,
      })),
    };
  },
};

interface JSearchJob { job_id: string; employer_name: string; employer_website: string | null; job_title: string; job_description: string; job_apply_link: string; job_employment_type?: string | null; job_is_remote?: boolean | null; job_city?: string | null; job_country?: string | null; job_location?: string | null; job_posted_at_datetime_utc?: string | null; job_offer_expiration_datetime_utc?: string | null; job_min_salary?: number | null; job_max_salary?: number | null; job_salary_period?: string | null; job_salary_currency?: string | null }
export const jsearch: SearchSource = {
  id: "jsearch",
  async search(q) {
    const missing = missingCredentials("jsearch");
    if (missing.length) throw notConfigured("JSearch", missing);
    const rapid = env().JSEARCH_HOST === "rapidapi";
    const u = new URL(rapid ? "https://jsearch.p.rapidapi.com/search" : "https://api.openwebninja.com/jsearch/search");
    u.searchParams.set("query", [q.text || "jobs", q.city ? `in ${q.city}` : q.country ? `in ${countryName(q.country)}` : ""].join(" ").trim());
    u.searchParams.set("page", "1");
    u.searchParams.set("num_pages", "2");
    if (q.country) u.searchParams.set("country", q.country.toLowerCase());
    if (q.remote) u.searchParams.set("work_from_home", "true");
    if (q.maxDaysOld) u.searchParams.set("date_posted", q.maxDaysOld <= 1 ? "today" : q.maxDaysOld <= 3 ? "3days" : q.maxDaysOld <= 7 ? "week" : "month");
    const key = env().JSEARCH_API_KEY!;
    const { data } = await api<{ data: JSearchJob[] | { jobs: JSearchJob[] } }>("JSearch", u, {
      timeoutMs: 40_000, headers: rapid ? { "x-rapidapi-key": key, "x-rapidapi-host": "jsearch.p.rapidapi.com" } : { "x-api-key": key },
    });
    const rows = Array.isArray(data.data) ? data.data : data.data?.jobs ?? [];
    return {
      partial: rows.length >= 20 ? "Showing the first two pages of results." : undefined,
      jobs: rows.filter((j) => j.job_apply_link).map((j) => {
        const place = parsePlace([j.job_city, j.job_country].filter(Boolean).join(", ") || j.job_location);
        return {
          externalId: j.job_id, companyName: j.employer_name ?? "", companyDomain: domainOf(j.employer_website), title: tidy(j.job_title), description: tidy(j.job_description ?? ""),
          location: j.job_location ?? ([j.job_city, j.job_country].filter(Boolean).join(", ") || null), country: j.job_country && /^[A-Z]{2}$/.test(j.job_country) ? j.job_country : place.country, city: j.job_city ?? place.city,
          workplace: j.job_is_remote ? ("remote" as const) : inferWorkplace(j.job_title), employment: inferEmployment(j.job_employment_type, j.job_title), level: inferLevel(j.job_title),
          salaryMin: j.job_min_salary ?? null, salaryMax: j.job_max_salary ?? null, salaryCurrency: j.job_salary_currency ?? null, salaryPeriod: (j.job_salary_period?.toLowerCase() as Period | undefined) ?? null,
          url: j.job_apply_link, applyUrl: j.job_apply_link, postedAt: j.job_posted_at_datetime_utc ?? null, expiresAt: j.job_offer_expiration_datetime_utc ?? null,
        };
      }),
    };
  },
};
