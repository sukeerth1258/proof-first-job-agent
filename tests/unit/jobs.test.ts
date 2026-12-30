import { describe, expect, it } from "vitest";
import { dedupeKey, inferLevel, requiredYears } from "@/lib/jobs";
import { matchJob, type MatchJob, type MatchProfile } from "@/lib/matching";
import { parsePlace } from "@/lib/places";
import { familyOf, relevance } from "@/lib/roles";
import { findSkills, jobSkills } from "@/lib/skills";
import { htmlToText, normaliseCompany, rootDomain, safeUrl } from "@/lib/text";
import { verifyJob, type VerificationInput } from "@/lib/verification";
import { readPeople } from "@/server/providers/company/site";
import { applyPattern, detectPattern } from "@/lib/email-pattern";
import { isPublicAddress, robotsAllows, safeFetch } from "@/server/net/safe-fetch";

describe("text", () => {
  it("turns markup into plain text and drops scripts", () => {
    expect(htmlToText("<p>Hi &amp; bye</p><script>alert(1)</script><ul><li>One</li><li>Two</li></ul>")).toBe("Hi & bye\n\n• One\n• Two");
    expect(htmlToText("&lt;p&gt;Escaped &amp;amp; fine&lt;/p&gt;")).toBe("Escaped & fine");
  });
  it("cleans company names and domains", () => {
    expect(normaliseCompany("Razorpay Software Private Limited")).toBe(normaliseCompany("Razorpay"));
    expect(rootDomain("careers.example.co.in")).toBe("example.co.in");
    expect(safeUrl("javascript:alert(1)")).toBeNull();
  });
});

describe("reading a listing", () => {
  it.each([["Bengaluru, India", "IN", "Bengaluru"], ["San Francisco, CA", "US", "San Francisco"], ["Remote - US", "US", null], ["London", "GB", "London"], ["Remote", null, null], ["Berlin, Germany; Paris", "DE", "Berlin"]])("places %s", (raw, country, city) => {
    expect(parsePlace(raw)).toEqual({ country, city });
  });
  it("finds skills without tripping on ordinary words", () => {
    expect(findSkills("We go above and beyond. Express yourself; react quickly to change.")).toEqual([]);
    expect(findSkills("Go, React and Node.js on AWS with k8s").sort()).toEqual(["AWS", "Go", "Kubernetes", "Node.js", "React"]);
    expect(findSkills("Java")).toEqual(["Java"]);
    expect(findSkills("JavaScript")).toEqual(["JavaScript"]);
  });
  it("separates must-haves from nice-to-haves", () => {
    expect(jobSkills("Requirements\n• Python\n• SQL\nNice to have\n• Kafka")).toEqual({ required: ["Python", "SQL"], preferred: ["Kafka"] });
  });
  it("reads years and level", () => {
    expect(requiredYears("You have 5+ years of experience in backend work. Founded 12 years ago.")).toBe(5);
    expect(requiredYears("3-5 years experience building APIs")).toBe(3);
    expect(requiredYears("Join us")).toBeNull();
    expect(inferLevel("Senior Software Engineer")).toBe("senior");
  });
  it("treats the same vacancy from two sources as one", () => {
    const a = { companyName: "Acme Inc.", title: "Software Engineer (Remote)", country: "IN", city: null, workplace: "remote" as const };
    expect(dedupeKey(a)).toBe(dedupeKey({ ...a, companyName: "ACME", title: "Software Engineer" }));
    expect(dedupeKey(a)).not.toBe(dedupeKey({ ...a, title: "Software Engineer II" }));
  });
});

const base: VerificationInput = {
  now: new Date("2026-12-29"), source: { id: "greenhouse", kind: "ats_board" }, title: "Engineer", description: "Build things. ".repeat(30), companyName: "Acme", companyDomain: "acme.com", companyVerified: true,
  url: "https://boards.greenhouse.io/acme/1", applyUrl: "https://boards.greenhouse.io/acme/1", postedAt: "2026-12-20", expiresAt: null, listing: "open", onEmployerBoard: false, staleDays: 45,
};
const agg: VerificationInput = { ...base, source: { id: "adzuna", kind: "aggregator" }, applyUrl: "https://www.adzuna.in/land/1" };
describe("verification", () => {
  it.each<[string, VerificationInput, string]>([
    ["an open listing on the employer's board", base, "verified"],
    ["a listing that has gone", { ...base, listing: "gone" }, "closed"],
    ["a passed deadline", { ...base, expiresAt: "2026-12-01" }, "expired"],
    ["a board listing not re-checked yet", { ...base, listing: "not_checked" }, "likely_genuine"],
    ["an aggregator listing we never checked", { ...agg, listing: "not_checked" }, "unverified"],
    ["an aggregator listing we can't reach", { ...agg, listing: "unreachable" }, "needs_review"],
    ["one that asks for a fee", { ...agg, description: `${base.description} Pay the registration fee to start.` }, "suspicious"],
    ["a reachable aggregator page with an unknown company", { ...agg, companyVerified: false, companyDomain: null }, "unverified"],
    ["an unnamed employer", { ...agg, companyName: "" }, "needs_review"],
  ])("%s is %s", (_n, input, status) => {
    const r = verifyJob(input);
    expect(r.status).toBe(status);
    expect(r.reasons.length).toBeGreaterThan(0);
  });
});

const me: MatchProfile = { skills: ["TypeScript", "React", "PostgreSQL"].map((name) => ({ name, claimIds: [name] })), years: 3, degree: "bachelor", country: "IN", countries: ["IN"], cities: [], workplaces: ["remote", "hybrid"], employments: [], salaryMin: 2000000, salaryCurrency: "INR", needsSponsorship: false };
const job: MatchJob = { title: "Engineer", description: "Requirements\n• TypeScript\n• React\n• Kubernetes\n• 3+ years of experience", country: "IN", city: "Pune", workplace: "remote", employment: "full_time", level: null, salaryMin: null, salaryMax: null, salaryCurrency: null, salaryPeriod: null };
describe("matching", () => {
  it("is the weighted average of the parts it could judge", () => {
    const m = matchJob(me, job);
    const known = m.parts.filter((p) => p.score !== null);
    expect(m.score).toBe(Math.round(known.reduce((n, p) => n + p.score! * p.weight, 0) / known.reduce((n, p) => n + p.weight, 0)));
    expect(m.missing).toEqual([{ name: "Kubernetes", required: true }]);
    expect(m.parts.find((p) => p.key === "salary")!.score).toBeNull();
  });
  it("gives no score when there's nothing to compare", () => {
    expect(matchJob({ ...me, skills: [] }, job).score).toBeNull();
    expect(matchJob(me, { ...job, description: "Come and work with us." }).score).toBeNull();
  });
  it("won't convert currencies, and honours a sponsorship refusal", () => {
    expect(matchJob(me, { ...job, salaryMax: 100000, salaryCurrency: "USD", salaryPeriod: "year" }).parts.find((p) => p.key === "salary")!.score).toBeNull();
    const abroad = matchJob({ ...me, countries: ["US"], needsSponsorship: true }, { ...job, country: "US", description: `${job.description}\nWe do not sponsor visas.` });
    expect(abroad.parts.find((p) => p.key === "location")!.score).toBe(0);
  });
});

describe("who to contact", () => {
  it.each([["Software Engineer, Growth", "engineering"], ["Machine Learning Engineer", "ai"], ["SEO Specialist", "marketing"], ["Product Designer", "design"], ["Sales Engineer", "sales"], ["Data Analyst", "data"], ["Office Assistant", "general"]])("%s is %s", (t, f) => expect(familyOf(t)).toBe(f));
  it("prefers the department, then managers, founders, recruiters", () => {
    expect(["CTO", "Engineering Manager", "Co-founder & CEO", "Talent Acquisition Partner"].map((t) => relevance(t, "engineering")?.tier)).toEqual([1, 2, 3, 4]);
    // The same jobs, worded the other way round.
    expect(([["Engineering Head", "engineering"], ["Marketing Head", "marketing"], ["Design Head", "design"], ["Sales Head, India", "sales"], ["Operations Head", "operations"], ["Head of Growth", "marketing"], ["Creative Director", "design"]] as const).map(([t, f]) => relevance(t, f)?.tier)).toEqual([1, 1, 1, 1, 1, 1, 1]);
    expect(relevance("Marketing Head", "engineering")).toBeNull();
    expect(relevance("Former CTO", "engineering")).toBeNull();
    expect(relevance("Chief Marketing Officer", "engineering")).toBeNull();
  });
});

describe("fetching outside pages", () => {
  it.each(["127.0.0.1", "10.1.2.3", "169.254.169.254", "192.168.1.1", "::1", "::ffff:127.0.0.1", "::ffff:7f00:1", "fd00::1", "0.0.0.0"])("treats %s as private", (ip) => expect(isPublicAddress(ip)).toBe(false));
  it("allows public addresses", () => expect(isPublicAddress("1.1.1.1")).toBe(true));
  it.each(["http://127.0.0.1/", "http://localhost/", "http://[::1]/", "file:///etc/passwd", "http://user:pw@example.com/", "http://example.com:6379/", "http://2130706433/"])("refuses %s", async (u) => {
    await expect(safeFetch(u)).rejects.toThrow(/not a public|not allowed|Only web/);
  });
  it("follows robots.txt, longest rule first", () => {
    const r = "User-agent: *\nDisallow: /private\nAllow: /private/ok\n\nUser-agent: otherbot\nDisallow: /";
    expect([robotsAllows(r, "/about"), robotsAllows(r, "/private/x"), robotsAllows(r, "/private/ok"), robotsAllows("User-agent: ProofFirstBot\nDisallow: /", "/")]).toEqual([true, false, true, false]);
  });
});

describe("reading people from a company's site", () => {
  const page = (...l: string[]) => l.map((x) => `<p>${x}</p>`).join("");
  it("doesn't mistake quoted customers for staff", () => {
    const people = readPeople(page("What our customers say about us", "It saved us.", "Rob Verbanac", "Director of IT", "Leadership", "Jaspreet Singh", "Founder &amp; Chief Executive Officer"), "https://x.example/company", "X");
    expect(people.map((p) => p.name)).toEqual(["Jaspreet Singh"]);
  });
  it("isn't switched off by menu links about customers or investors", () => {
    const html = "<ul><li><a>Customers</a></li><li><a>Investor relations</a></li><li><a>Customer portal</a></li></ul><h3>Manav Khurana</h3><p>Chief Product and Marketing Officer</p>";
    expect(readPeople(html, "https://x.example/team", "X").map((p) => p.name)).toEqual(["Manav Khurana"]);
  });
  it("leaves out board members listed with another organisation", () => {
    expect(readPeople(page("Leadership", "Ana Diaz", "Managing Director, Private Equity, Otherco"), "https://x.example/about", "X")).toEqual([]);
    for (const t of ["Managing Director, Oak Capital", "General Partner, Growth", "Director, Data Collective"]) expect(readPeople(page("Leadership", "Ana Diaz", t), "https://x.example/about", "X"), t).toEqual([]);
    for (const t of ["Director, Engineering", "Managing Director, India", "Director, Sales & Marketing"]) expect(readPeople(page("Leadership", "Ana Diaz", t.replace("&", "&amp;")), "https://x.example/about", "X").map((p) => p.title), t).toEqual([t]);
  });
  it("reads names and titles that share a line, and skips menus and other employers", () => {
    expect(readPeople(page("Tom Moor Head of Engineering", "Partner Academy", "Become a Partner Manager", "Ana Diaz", "VP Engineering at Otherco"), "https://x.example/about", "X").map((p) => [p.name, p.title])).toEqual([["Tom Moor", "Head of Engineering"]]);
  });
});
describe("guessing an address format", () => {
  it("needs two agreeing examples", () => {
    expect(detectPattern([{ name: "Ana Diaz", email: "ana.diaz@x.com" }])).toBeNull();
    expect(detectPattern([{ name: "Ana Diaz", email: "ana.diaz@x.com" }, { name: "Bo Li", email: "bo.li@x.com" }])).toBe("{first}.{last}");
    expect(detectPattern([{ name: "Ana Diaz", email: "ana@x.com" }, { name: "Bo Li", email: "bo.li@x.com" }])).toBeNull();
    expect(applyPattern("{f}{last}", "Dr. Séan O'Brien")).toBe("sobrien");
  });
});
