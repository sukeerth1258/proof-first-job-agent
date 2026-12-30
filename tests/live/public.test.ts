import { describe, expect, it } from "vitest";
import { ashby, greenhouse, lever } from "@/server/providers/jobs/boards";
import { arbeitnow, remotive } from "@/server/providers/jobs/search";
import { readSite } from "@/server/providers/company/site";
import { wikidataCompany } from "@/server/providers/company/wikidata";

// These call the real services. Nothing here is mocked and none of them needs a key.
describe("job sources that need no key", () => {
  it.each([[greenhouse, "groww", "Groww"], [lever, "cred", "CRED"], [ashby, "linear", "Linear"]] as const)("$id lists and re-checks a real vacancy", async (src, board, name) => {
    const jobs = await src.list(board, name);
    expect(jobs.length).toBeGreaterThan(0);
    const j = jobs[0]!;
    expect(j.title).toBeTruthy();
    expect(j.applyUrl).toMatch(/^https:/);
    expect(j.description).not.toMatch(/<\/?[a-z]+>|&[a-z]+;/i);
    expect((await src.check(board, j.externalId)).open).toBe(true);
    expect((await src.check(board, `${board}:00000000-0000-0000-0000-000000000000`).catch((e) => ({ open: String(e) }))).open).not.toBe(true);
  });
  it.each([remotive, arbeitnow])("$id searches", async (src) => {
    const r = await src.search({ text: "engineer" });
    expect(r.jobs.length).toBeGreaterThan(0);
    expect(r.jobs[0]!.postedAt).toMatch(/^20/);
  });
});
describe("company research", () => {
  it("reads a real company from its site and Wikidata", async () => {
    const [site, wiki] = await Promise.all([readSite("razorpay.com"), wikidataCompany("Razorpay", "razorpay.com")]);
    console.log(JSON.stringify({ site: { ...site, pages: site.pages.map((p) => [p.url, p.text.length]) }, wiki }, null, 1));
    expect(site.reachable).toBe(true);
  });
  it.each([["GitLab", "gitlab.com", 3], ["Druva", "druva.com", 4], ["Linear", "linear.app", 4]] as const)("finds leaders on %s's own site", async (name, domain, atLeast) => {
    const { people } = await readSite(domain, name);
    console.log(name, people.map((p) => `${p.name} = ${p.title}`).join("; "));
    expect(people.length).toBeGreaterThanOrEqual(atLeast);
  });
  it("won't match a company by name alone", async () => expect(await wikidataCompany("Stripe", "not-stripe.example")).toBeNull());
});
