import { describe, expect, it } from "vitest";
import { letterWarnings, resumeWarnings } from "@/lib/checks";
import { assembleResume, type ClaimLike } from "@/lib/documents";

const claims: ClaimLike[] = [
  { id: "a", kind: "experience", title: "Backend developer", description: "Built the order service in TypeScript and PostgreSQL.\nCut the slowest page from 4 seconds to 900 ms.", data: { organisation: "Example Orbit", start: "2022-06", current: true } },
  { id: "b", kind: "skill", title: "PostgreSQL", description: "", data: {} },
];
const me = { full_name: "Asha Example", headline: "Backend developer", summary: null, contact_email: "asha@example.test", phone: null, city: "Bengaluru", country: "IN", linkedin_url: null, github_url: null, portfolio_url: null };
const resume = () => assembleResume(me, "India", claims);

describe("checking a resume against what's been confirmed", () => {
  it("has nothing to say about a resume built from confirmed claims", () => expect(resumeWarnings(resume(), claims)).toEqual([]));
  it("points at a figure and a skill nobody confirmed", () => {
    const r = resume(); r.sections[0]!.items[0]!.bullets[0]!.text = "Served 90,000 orders a day with Kubernetes.";
    const w = resumeWarnings(r, claims);
    expect(w.map((x) => x.at)).toEqual(["bullet:a:0", "bullet:a:0"]);
    expect(w.map((x) => x.why).join(" ")).toMatch(/90000.*Kubernetes/);
  });
  it("catches a job title that was changed on the resume", () => { const r = resume(); r.sections[0]!.items[0]!.heading = "Head of Engineering"; expect(resumeWarnings(r, claims)).toMatchObject([{ at: "item:a", stale: "a", text: "Head of Engineering" }]); });
  it("catches a claim that was withdrawn after the resume was made", () => expect(resumeWarnings(resume(), [claims[1]!]).some((w) => w.at === "item:a" && !w.stale)).toBe(true));
  it("lets a letter mention what the job advert says, but not invent results", () => {
    expect(letterWarnings([{ text: "You need Kubernetes, which I haven't used yet.", claimIds: [] }], claims, "We use Kubernetes")).toEqual([]);
    expect(letterWarnings([{ text: "I grew revenue by 240%.", claimIds: [] }], claims, "")).toHaveLength(1);
  });
});
