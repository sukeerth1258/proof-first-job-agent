import "server-only";
import { randomInt } from "node:crypto";
import type { z } from "zod";
import type { MatchProfile } from "@/lib/matching";
import type { ClaimData, ClaimKind, preferencesInput, profileInput } from "@/lib/profile";
import { asUser, db } from "../db";
import { env } from "../env";
import { AppError, badRequest } from "../errors";
import { api } from "../net/api";
import { audit } from "../ops";
import { array, assignments, json, sql } from "../sql";

export interface Profile {
  user_id: string; full_name: string; contact_email: string | null; phone: string | null; country: string | null; city: string | null; headline: string | null; summary: string | null;
  linkedin_url: string | null; github_url: string | null; github_verified_at: string | null; portfolio_url: string | null; notice_period_days: number | null; available_from: string | null;
  work_authorization: string[]; theme: "light" | "dark" | "system"; onboarding_completed_at: string | null;
}
export interface Preferences {
  roles: string[]; industries: string[]; companies: string[]; countries: string[]; cities: string[]; workplace_types: string[]; employment_types: string[]; experience_level: string | null;
  years_experience: number | null; salary_min: number | null; salary_currency: string; needs_visa_sponsorship: boolean; startup_friendly: boolean; daily_email_limit: number;
}

export async function getProfile(userId: string) {
  return asUser(userId, async (t) => ({
    profile: (await t.one<Profile>(sql`select user_id, full_name, contact_email, phone, country, city, headline, summary, linkedin_url, github_url, github_verified_at, portfolio_url,
      notice_period_days, available_from, work_authorization, theme, onboarding_completed_at from profiles`))!,
    preferences: (await t.one<Preferences>(sql`select roles, industries, companies, countries, cities, workplace_types, employment_types, experience_level, years_experience,
      salary_min, salary_currency, needs_visa_sponsorship, startup_friendly, daily_email_limit from preferences`))!,
  }));
}

const bind = (v: Record<string, unknown>) =>
  Object.fromEntries(Object.entries(v).filter(([, x]) => x !== undefined).map(([k, x]) => [k, k === "work_authorization" ? json(x) : Array.isArray(x) ? array(x) : x]));

export async function updateProfile(userId: string, input: z.output<typeof profileInput>) {
  const values = bind(input);
  if (!Object.keys(values).length) return;
  if (input.github_url !== undefined)
    // Pointing at another account means proving that one afresh.
    await db.all(sql`update profiles set github_verified_at = null, github_challenge = null where user_id = ${userId} and github_url is distinct from ${input.github_url}`);
  await asUser(userId, (t) => t.all(sql`update profiles set ${assignments(values)} where user_id = ${userId}`));
}
export async function updatePreferences(userId: string, input: z.output<typeof preferencesInput>) {
  const values = bind(input);
  if (Object.keys(values).length) await asUser(userId, (t) => t.all(sql`update preferences set ${assignments(values)} where user_id = ${userId}`));
}
export const setTheme = (userId: string, theme: string) => asUser(userId, (t) => t.all(sql`update profiles set theme = ${theme} where user_id = ${userId}`));
export const finishOnboarding = (userId: string) =>
  asUser(userId, (t) => t.all(sql`update profiles set onboarding_completed_at = coalesce(onboarding_completed_at, now()) where user_id = ${userId}`));

export const githubLogin = (url: string | null) => url?.match(/^https:\/\/(?:www\.)?github\.com\/([a-z\d](?:[a-z\d-]{0,38}))$/i)?.[1] ?? null;
export function github<T>(path: string, okStatus: number[] = []) {
  const token = env().GITHUB_TOKEN;
  return api<T>("GitHub", `https://api.github.com${path}`, {
    okStatus, headers: { accept: "application/vnd.github+json", "user-agent": "proof-first", ...(token ? { authorization: `Bearer ${token}` } : {}) },
  });
}

/** Ownership is proved by putting a short code in the public GitHub bio. */
export async function startGithubCheck(userId: string): Promise<{ code: string; login: string }> {
  const p = await db.one<{ github_url: string | null; github_challenge: string | null }>(sql`select github_url, github_challenge from profiles where user_id = ${userId}`);
  const login = githubLogin(p?.github_url ?? null);
  if (!login) throw badRequest("Add your GitHub profile address first, like https://github.com/yourname.");
  const code = p?.github_challenge ?? `proof-${randomInt(100000, 999999)}`;
  await db.all(sql`update profiles set github_challenge = ${code} where user_id = ${userId}`);
  return { code, login };
}
export async function finishGithubCheck(userId: string) {
  const p = await db.one<{ github_url: string | null; github_challenge: string | null }>(sql`select github_url, github_challenge from profiles where user_id = ${userId}`);
  const login = githubLogin(p?.github_url ?? null);
  if (!login || !p?.github_challenge) throw badRequest("Start the check first.");
  const { data, status } = await github<{ bio: string | null }>(`/users/${login}`, [404]);
  if (status === 404) throw badRequest(`GitHub has no account called ${login}.`);
  if (!data.bio?.includes(p.github_challenge)) throw new AppError(409, "code_not_found", `We couldn't find ${p.github_challenge} in the bio of ${login}. GitHub can take a minute to show changes.`);
  await db.all(sql`update profiles set github_verified_at = now(), github_challenge = null where user_id = ${userId}`);
  await audit("user", "github.verified", { userId, detail: { login } });
}

export interface UsableClaim { id: string; kind: ClaimKind; title: string; description: string; data: ClaimData; status: "verified" | "user_confirmed" }
/** The only claims generated material may draw on. */
export const usableClaims = (userId: string) =>
  asUser(userId, (t) => t.all<UsableClaim>(sql`select id, kind, title, description, data, status from claims where status in ('verified','user_confirmed')
    order by kind, coalesce(data->>'end', '9999') desc, coalesce(data->>'start', '') desc, created_at`));

const toMonths = (d: string) => Number(d.slice(0, 4)) * 12 + (d.length > 4 ? Number(d.slice(5, 7)) - 1 : 0);
/** Years worked, counting overlapping jobs once. */
export function yearsFrom(claims: Pick<UsableClaim, "kind" | "data">[], now = new Date()): number | null {
  const spans = claims.filter((c) => (c.kind === "experience" || c.kind === "internship") && c.data.start)
    .map((c) => [toMonths(c.data.start!), c.data.current || !c.data.end ? now.getUTCFullYear() * 12 + now.getUTCMonth() : toMonths(c.data.end)] as const)
    .sort((a, b) => a[0] - b[0]);
  if (!spans.length) return null;
  let total = 0, until = -Infinity;
  for (const [s, e] of spans) { total += Math.max(0, e - Math.max(s, until)); until = Math.max(until, e); }
  return Math.round((total / 12) * 10) / 10;
}
export function degreeFrom(claims: Pick<UsableClaim, "kind" | "title" | "data">[]): MatchProfile["degree"] {
  const t = claims.filter((c) => c.kind === "education").map((c) => `${c.title} ${c.data.degree ?? ""}`).join(" | ").toLowerCase();
  if (!t) return null;
  if (/ph\.?d|doctor/.test(t)) return "phd";
  if (/master|m\.?tech|mba|\bm\.?sc?\b|\bm\.?a\b|\bmca\b/.test(t)) return "master";
  if (/bachelor|b\.?tech|\bb\.?e\b|\bb\.?sc?\b|\bb\.?a\b|b\.?com|\bbba\b|\bbca\b|undergraduate/.test(t)) return "bachelor";
  return "other";
}
export async function matchProfile(userId: string): Promise<MatchProfile> {
  const [{ profile: p, preferences: f }, claims] = await Promise.all([getProfile(userId), usableClaims(userId)]);
  const skills = new Map<string, string[]>();
  for (const c of claims) for (const name of c.kind === "skill" ? [c.title] : c.data.tech ?? []) skills.set(name, [...(skills.get(name) ?? []), c.id]);
  return {
    skills: [...skills].map(([name, claimIds]) => ({ name, claimIds })), years: f.years_experience ?? yearsFrom(claims), degree: degreeFrom(claims), country: p.country, countries: f.countries, cities: f.cities,
    workplaces: f.workplace_types, employments: f.employment_types, salaryMin: f.salary_min, salaryCurrency: f.salary_currency, needsSponsorship: f.needs_visa_sponsorship,
  };
}
