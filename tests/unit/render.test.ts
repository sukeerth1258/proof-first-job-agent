import { expect, it } from "vitest";
import { extractText, getDocumentProxy } from "unpdf";
import mammoth from "mammoth";
import { mkdirSync, writeFileSync } from "node:fs";
import { assembleResume, type ClaimLike, TEMPLATES } from "@/lib/documents";
import { answerFor, slotFor } from "@/lib/form-map";
import { renderLetter, renderResume } from "@/server/render/files";

const claims: ClaimLike[] = [
  { id: "1", kind: "experience", title: "Backend Engineer", description: "Built an order service in TypeScript and PostgreSQL handling 2,000 orders a day.\nCut p95 latency by 40% by moving reads to a replica.", data: { organisation: "Orbit Labs", location: "Bengaluru", start: "2022-01", current: true } },
  { id: "2", kind: "project", title: "Ledger CLI", description: "Double-entry bookkeeping from the terminal, written in Go.", data: { url: "https://github.com/example/ledger", tech: ["Go"] } },
  { id: "3", kind: "education", title: "B.Tech, Computer Science", description: "", data: { organisation: "NIT Trichy", start: "2017", end: "2021", grade: "8.4 CGPA" } },
  { id: "4", kind: "skill", title: "TypeScript", description: "", data: {} }, { id: "5", kind: "skill", title: "PostgreSQL", description: "", data: {} },
];
const r = assembleResume({ full_name: "Zoë Rao-Łukasz", headline: "Backend engineer", summary: "Backend engineer who likes small, boring services.", contact_email: "zoe@test.example", phone: "+91 90000 00000", city: "Bengaluru", country: "IN", linkedin_url: "https://www.linkedin.com/in/example", github_url: null, portfolio_url: null }, "India", claims);

it.each(TEMPLATES)("%s: a parser reads the same words from the PDF and the DOCX, in order", async (t) => {
  const [pdf, docx] = await Promise.all([renderResume(r, t, "pdf"), renderResume(r, t, "docx")]);
  const { text } = await extractText(await getDocumentProxy(new Uint8Array(pdf.bytes)), { mergePages: true });
  const word = (await mammoth.extractRawText({ buffer: docx.bytes })).value;
  for (const s of [text, word]) {
    const flat = s.replace(/\s+/g, " ");
    const at = ["Zoë Rao-Łukasz", "zoe@test.example", "Summary", "Skills", "Experience", "Orbit Labs", "Cut p95 latency by 40%", "Projects", "Education", "8.4 CGPA"].map((x) => flat.indexOf(x));
    expect(at.every((x) => x >= 0), flat).toBe(true);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
  }
  if (process.env.OUT) { mkdirSync(process.env.OUT, { recursive: true }); writeFileSync(`${process.env.OUT}/${t}.pdf`, pdf.bytes); }
  expect(pdf.filename).toMatch(/^[\w-]+\.pdf$/);
});
it("renders a letter", async () => expect((await renderLetter("Asha Rao", "a@x.example", [{ text: "Dear team,", claimIds: [] }], "pdf")).bytes.length).toBeGreaterThan(1000));

const q = (label: string, type: "text" | "select" | "file" = "text", name = "question_1") => ({ name, label, type });
it.each([["Gender", "sensitive"], ["What is your current country of residence?", "country"], ["Which country are you a citizen of, and which passport do you hold?", "sensitive"], ["Are you a protected veteran?", "sensitive"], ["Do you have a disability that requires adjustments?", "sensitive"], ["I agree to the privacy policy", "consent"], ["LinkedIn Profile", "linkedin"], ["Will you now or in the future require visa sponsorship?", "sponsorship"], ["Are you legally authorized to work in India?", "authorised"], ["Expected salary", "salary"], ["Current company", "company"], ["Describe a time you emailed a customer who was unhappy and how you resolved it", "other"]] as const)("reads %s as %s", (label, slot) => expect(slotFor(q(label))).toBe(slot));
it("answers work rights only for a country the person listed", () => {
  const f = { full_name: "Asha Rao", headline: null, summary: null, contact_email: null, phone: null, city: null, country: "IN", linkedin_url: null, github_url: null, portfolio_url: null, notice_period_days: null, available_from: null, work_authorization: ["IN"], salary: null, needsSponsorship: false, years: null, currentCompany: null, currentTitle: null, countryName: "India", jobCountry: "IN" };
  const ask = { ...q("Are you authorised to work in this country?", "select"), required: true, options: [{ label: "Yes", value: "1" }, { label: "No", value: "0" }] };
  expect(answerFor(ask, f).answer).toBe("1");
  expect(answerFor(ask, { ...f, jobCountry: "US" }).answer).toBeNull();
  expect(answerFor(ask, { ...f, jobCountry: null }).answer).toBeNull();
});
