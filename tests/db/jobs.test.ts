import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/server/db";
import { sql } from "@/server/sql";
import { getJob, listJobs, saveJobs, storeJobs } from "@/server/services/jobs";
import type { JobDraft } from "@/lib/jobs";
import { newUser, testDb } from "../support/pg";
import { person } from "../support/world";

let pg: PGlite, me: string, other: string;
const draft = (n: number, o: Partial<JobDraft> = {}): JobDraft => ({
  externalId: `t:${n}`, boardToken: "t", companyName: "Trial Works", companyDomain: "trial.example", title: `Data Engineer ${n}`, location: "Pune, India", country: "IN", city: "Pune", employment: "full_time", workplace: "hybrid",
  description: "Trial Works makes things people like using every single day of the week.\nWhat you'll do\n• Build pipelines in Python and PostgreSQL that other teams rely on.\n• Keep them running and explain them to people who don't write code.",
  url: `https://jobs.example/t/${n}`, applyUrl: `https://jobs.example/t/${n}/apply`, postedAt: new Date(Date.now() - n * 86_400_000).toISOString(), ...o,
});
beforeAll(async () => { pg = await testDb(); me = await newUser(pg); other = await newUser(pg); await person(me); });
afterAll(() => pg.close());

describe("storing what a source returned", () => {
  it("keeps cents, and one odd listing doesn't cost us the rest", async () => {
    const r = await storeJobs("ashby", [draft(1, { salaryMin: 62.98, salaryMax: 70.5, salaryCurrency: "USD", salaryPeriod: "hour" }), draft(2, { salaryMin: Number.NaN, salaryMax: 1e40, salaryPeriod: "fortnight" as never }), draft(3)], { listing: "open" });
    expect(r.inserted).toBe(3);
    const rows = await db.all<{ salary_min: number | null; salary_max: number | null; salary_period: string | null }>(sql`select salary_min, salary_max, salary_period from jobs where external_id in ('t:1','t:2') order by external_id`);
    expect(rows).toEqual([{ salary_min: 62.98, salary_max: 70.5, salary_period: "hour" }, { salary_min: null, salary_max: null, salary_period: null }]);
  });
  it("counts a listing seen again as nothing new", async () => expect((await storeJobs("ashby", [draft(1), draft(4)], { listing: "open" })).inserted).toBe(1));
  it("refuses links that aren't web addresses", async () => expect((await storeJobs("ashby", [draft(9, { url: "javascript:alert(1)" })], { listing: "open" })).inserted).toBe(0));
});
describe("listing jobs", () => {
  it("starts the summary at the work, not the company", async () => { const [j] = (await listJobs(me, { q: "data engineer" })).jobs; expect(j!.snippet).toMatch(/^Build pipelines in Python/); });
  it("filters by place, kind, pay and age", async () => {
    await storeJobs("lever", [draft(20, { title: "Sales Lead", country: "US", city: "Austin", location: "Austin, TX", workplace: "onsite", salaryMin: 120_000, salaryCurrency: "USD", salaryPeriod: "year" }), draft(60, { title: "Old Data Role" }), draft(21, { title: "Hourly Contractor", salaryMin: 62.98, salaryCurrency: "USD", salaryPeriod: "hour" }), draft(22, { title: "Junior Hourly", salaryMin: 20, salaryCurrency: "USD", salaryPeriod: "hour" })], { listing: "open" });
    const titles = async (f: Parameters<typeof listJobs>[1]) => (await listJobs(me, f)).jobs.map((j) => j.title).sort();
    expect(await titles({ country: "US" })).toEqual(["Sales Lead"]);
    expect(await titles({ workplace: ["onsite"] })).toEqual(["Sales Lead"]);
    expect(await titles({ salaryMin: 100_000, salaryCurrency: "USD" })).toEqual(["Hourly Contractor", "Sales Lead"]); // $62.98 an hour is about $131,000 a year
    expect(await titles({ days: 10 })).not.toContain("Old Data Role");
    expect(await titles({ company: "100%_" })).toEqual([]);
  });
  it("keeps one person's saved list away from everyone else", async () => {
    const id = (await listJobs(me, { q: "sales" })).jobs[0]!.id;
    await saveJobs(me, [id], true);
    expect((await listJobs(me, { saved: true })).total).toBe(1);
    expect((await listJobs(me, { mine: true })).total).toBe(1);
    expect((await listJobs(other, { mine: true })).total).toBe(0);
    expect((await getJob(other, id)).saved).toBe(false);
  });
});
