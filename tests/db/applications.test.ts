import type { PGlite } from "@electric-sql/pglite";
import { afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { setAiTransport } from "@/server/ai/client";
import { db } from "@/server/db";
import { charge, refund } from "@/server/ops";
import { addNote, approveApplication, deleteApplications, editPack, getPack, listApplications, moveSubmission, reportOutcome, requestPrepare, saveAnswer, skipApplication, startSubmission, undoApproval, updateStatus } from "@/server/services/applications";
import { dashboard, setEmergencyStop } from "@/server/services/account";
import { listInterviews, practise, prepare, saveInterview, toIcs } from "@/server/services/interviews";
import { getJob, listJobs, saveJobs } from "@/server/services/jobs";
import { createExtensionToken, extensionEvent, extensionFile, extensionLookup, extensionUser, pageMatches, setEmployerKey } from "@/server/services/submission";
import { updateProfile } from "@/server/services/profile";
import { publishPortfolio, saveResume, startPortfolio } from "@/server/services/studio";
import { sql } from "@/server/sql";
import { newUser, testDb } from "../support/pg";
import { boardClosed, boardOpen, calls, credits, newJob, on, person, QUESTIONS, reply, reset, stubNetwork, work } from "../support/world";

let pg: PGlite, u: string;
beforeAll(async () => { pg = await testDb(); stubNetwork(); });
beforeEach(async () => { reset(); boardOpen(); u = await newUser(pg); await person(u); });
afterEach(() => setAiTransport(undefined));

async function ready() {
  const job = await newJob();
  expect((await requestPrepare(u, [job.id])).started).toBe(1);
  await work();
  const app = (await listApplications(u))[0]!;
  return { job, id: app.id };
}
const approve = async (id: string) => approveApplication(u, id, (await getPack(u, id)).hash);

it("prepares a pack from confirmed claims, and leaves personal questions to the person", async () => {
  const { id } = await ready();
  const p = await getPack(u, id);
  expect(p.app.status).toBe("ready_for_review");
  expect(p.resume!.generator).toBe("assembled");
  expect(JSON.stringify(p.resume!.content)).toContain("Cut p95 latency by 40%");
  expect(p.answers.map((a) => [a.field_name, a.answer])).toEqual([["first_name", "Asha"], ["last_name", "Rao"], ["email", "asha@test.example"], ["question_1", "30 days"], ["question_2", null]]);
  expect(p.warnings).toEqual([]);
  expect(p.blockers).toEqual([]);
  expect(await credits(u, "application_packs")).toBe(1);
});
it("shows the proof behind the claims it uses, and only those", async () => {
  const { id } = await ready(), before = await getPack(u, id);
  const used = JSON.stringify(before.resume!.content), claims = await db.all<{ id: string; title: string }>(sql`select id, title from claims where user_id = ${u}`), mine = claims.find((c) => used.includes(c.id))!;
  expect(before.proof).toEqual([]);
  const [spare] = await db.all<{ id: string }>(sql`insert into claims (user_id, kind, title, status) values (${u}, 'project', 'Not on this resume', 'unverified') returning id`);
  await db.all(sql`insert into evidence (user_id, claim_id, type, title, url) values (${u}, ${mine.id}, 'url', 'Write-up', 'https://example.test/work'), (${u}, ${spare!.id}, 'url', 'Elsewhere', 'https://example.test/other')`);
  const after = await getPack(u, id);
  expect(after.proof.map((e) => [e.claim, e.title])).toEqual([[mine.title, "Write-up"]]);
  // It's for the person to see. It isn't part of what is approved and sent.
  expect(after.hash).toBe(before.hash);
});
it("returns the credit when the vacancy has closed, and charges again if it's retried", async () => {
  const job = await newJob();
  boardClosed();
  await requestPrepare(u, [job.id]);
  await work();
  const [app] = await listApplications(u);
  expect(app).toMatchObject({ status: "saved", verification_status: "closed" });
  expect(await credits(u, "application_packs")).toBe(0);
  // Told once, with the credit mentioned.
  const told = await db.all<{ body: string }>(sql`select body from notifications where user_id = ${u}`);
  expect(told).toHaveLength(1); expect(told[0]!.body).toContain("Your credit was returned");
  boardOpen();
  await db.all(sql`update jobs set verification_status = 'verified', closed_at = null where id = ${job.id}`);
  expect((await requestPrepare(u, [job.id])).started).toBe(1);
  await work();
  expect((await listApplications(u))[0]!.status).toBe("ready_for_review");
  expect(await credits(u, "application_packs")).toBe(1);
});
it("charges again after a refund, each round once", async () => {
  await charge(u, "ai_documents", "k", "t"); await refund(u, "k", "t");
  await charge(u, "ai_documents", "k", "t"); await charge(u, "ai_documents", "k", "t");
  expect(await credits(u, "ai_documents")).toBe(1);
  expect(await refund(u, "k", "t")).toBe(true);
  expect(await refund(u, "k", "t")).toBe(false);
  expect(await credits(u, "ai_documents")).toBe(0);
});
it("blocks approval until required questions are answered", async () => {
  boardOpen([...QUESTIONS, { label: "Why do you want to work here?", required: true, fields: [{ name: "question_9", type: "textarea", values: [] }] }]);
  const { id } = await ready();
  await expect(approve(id)).rejects.toMatchObject({ status: 400 });
  const p = await getPack(u, id);
  await saveAnswer(u, id, p.answers.find((a) => a.field_name === "question_9")!.id, "The work is close to what I do now.");
  await approve(id);
});
it("withdraws approval when anything changes, and refuses a stale review", async () => {
  const { id } = await ready();
  const stale = (await getPack(u, id)).hash;
  await approve(id);
  await expect(startSubmission(u, id, "extension")).rejects.toMatchObject({ code: "undo_window" });
  const a = (await getPack(u, id)).answers.find((x) => x.field_name === "question_1")!;
  await saveAnswer(u, id, a.id, "60 days");
  expect((await getPack(u, id)).app.status).toBe("ready_for_review");
  await expect(startSubmission(u, id, "extension")).rejects.toMatchObject({ code: "not_approved" });
  await expect(approveApplication(u, id, stale)).rejects.toMatchObject({ code: "changed" });
  await approve(id); await undoApproval(u, id);
  expect((await getPack(u, id)).approval).toBeNull();
});
it("reaches 'submitted' only through a confirmation, by extension", async () => {
  const { id, job } = await ready();
  await approve(id); await work();
  const { submissionId } = await startSubmission(u, id, "extension");
  const { token } = await createExtensionToken(u);
  expect(await extensionUser(`Bearer ${token}`)).toBe(u);
  await expect(extensionUser("Bearer pfx_nope")).rejects.toMatchObject({ status: 401 });
  const url = `https://job-boards.greenhouse.io/acme/jobs/${job.externalId.split(":")[1]}`;
  const { match } = await extensionLookup(u, url);
  expect(match!.answers.find((a) => a.label === "Gender")).toMatchObject({ value: null, slot: "sensitive" });
  const pdf = await extensionFile(u, submissionId, "resume");
  expect(pdf.filename).toBe("Asha-Rao-Resume.pdf");
  expect(pdf.bytes.subarray(0, 5).toString()).toBe("%PDF-");
  await expect(extensionEvent(u, submissionId, { type: "confirmed", url })).rejects.toThrow(/Nothing was submitted/);
  await expect(extensionEvent(u, submissionId, { type: "submit_pressed", url: "https://job-boards.greenhouse.io/acme/jobs/999999" })).rejects.toThrow(/isn't the vacancy/);
  await extensionEvent(u, submissionId, { type: "submit_pressed", url });
  expect((await getPack(u, id)).app.status).toBe("confirmation_pending");
  await expect(startSubmission(u, id, "extension")).rejects.toBeTruthy();
  await expect(deleteApplications(u, [id])).rejects.toMatchObject({ code: "in_flight" });
  await extensionEvent(u, submissionId, { type: "confirmed", url, detail: "Thank you for applying" });
  const p = await getPack(u, id);
  expect(p.app.status).toBe("submitted");
  expect(p.submissions[0]).toMatchObject({ status: "confirmed", confirmation_source: "page_detected", confirmation_detail: "Thank you for applying" });
  await moveSubmission(u, submissionId, "failed", { error: "late" });
  expect((await getPack(u, id)).app.status).toBe("submitted");
});
it("records a self-reported application as exactly that", async () => {
  const { id } = await ready();
  await approve(id); await work();
  const { submissionId } = await startSubmission(u, id, "manual");
  expect((await getPack(u, id)).app.status).toBe("approved");
  await reportOutcome(u, submissionId, true);
  expect((await getPack(u, id)).submissions[0]).toMatchObject({ confirmation_source: "user_reported" });
});
it("uses an employer-issued key once, and treats a server error as unconfirmed", async () => {
  await setEmployerKey(u, { sourceId: "greenhouse", board: "acme", key: "test-key", authorisedBy: "Acme" });
  const { id } = await ready();
  await approve(id); await work();
  on(/boards-api.*\/jobs\/\d+$/, (c) => (c.method === "POST" ? reply({}, 500) : reply({ questions: QUESTIONS })));
  await startSubmission(u, id, "employer_api");
  await work(); await work();
  expect(calls.filter((c) => c.method === "POST")).toHaveLength(1);
  expect(calls.find((c) => c.method === "POST")!.headers.get("authorization")).toBe(`Basic ${Buffer.from("test-key:").toString("base64")}`);
  expect((await getPack(u, id)).app.status).toBe("confirmation_pending");
  await db.all(sql`delete from employer_api_credentials`);
});
it("matches a page to a vacancy by its ID, not by its site", () => {
  const s = { application_url: "https://boards.greenhouse.io/acme/jobs/12", external_id: "acme:12" };
  expect(pageMatches("https://job-boards.greenhouse.io/acme/jobs/12?x=1", s)).toBe(true);
  expect(pageMatches("https://job-boards.greenhouse.io/embed/job_app?for=acme&token=12", s)).toBe(true);
  expect(pageMatches("https://job-boards.greenhouse.io/acme/jobs/123", s)).toBe(false);
  expect(pageMatches("https://evil.example/acme/jobs/12", s)).toBe(false);
});
it("stops everything when the emergency stop is on", async () => {
  const { id } = await ready();
  await approve(id); await work();
  await setEmergencyStop(u, true);
  await expect(startSubmission(u, id, "manual")).rejects.toMatchObject({ code: "emergency_stop" });
  await expect(requestPrepare(u, [(await newJob()).id])).rejects.toMatchObject({ code: "emergency_stop" });
});
it("drops invented claims from Claude's draft and says so", async () => {
  setAiTransport((async (r: { task: string; trusted: Record<string, { id: string; kind: string }[]> }) => {
    const exp = r.trusted["Confirmed claims"]!.find((c) => c.kind === "experience")!.id;
    const value = r.task === "resume.tailor"
      ? { headline: "Backend Engineer", summary: { text: "Backend engineer who runs Kafka clusters.", claim_ids: [exp] }, skills: ["TypeScript"], items: [{ claim_id: exp, bullets: [{ text: "Cut p95 latency by 40% on the order service.", claim_ids: [exp] }, { text: "Cut costs by 75%.", claim_ids: [exp] }] }] }
      : r.task === "letter.write" ? { paragraphs: [{ text: "At Orbit I built an order service in TypeScript.", claim_ids: [exp] }, { text: "I have 12 years of Kafka.", claim_ids: [exp] }] } : { answers: [] };
    return { value, costMicros: 10, units: {} };
  }) as never);
  vi.stubEnv("ANTHROPIC_API_KEY", "test");
  const { tailorFor, writeLetter, getResume, getLetter } = await import("@/server/services/studio");
  const job = await newJob();
  const r = await tailorFor(u, job.id);
  const c = (await getResume(u, r.id)).content;
  expect(r.dropped.map((d) => d.text)).toEqual(expect.arrayContaining(["Cut costs by 75%.", "Backend engineer who runs Kafka clusters."]));
  expect(c.sections[0]!.items[0]!.bullets.map((b) => b.text)).toEqual(["Cut p95 latency by 40% on the order service."]);
  const l = await writeLetter(u, job.id);
  expect(l.dropped).toHaveLength(1);
  expect(JSON.stringify((await getLetter(u, l.id)).paragraphs)).not.toContain("Kafka");
  expect(await credits(u, "ai_documents")).toBe(2);
});
it("tracks, skips, interviews and summarises", async () => {
  const { id } = await ready();
  await addNote(u, id, "Rang them");
  await expect(updateStatus(u, [id], "submitted")).rejects.toThrow(/once it's confirmed/);
  await updateStatus(u, [id], "interview");
  const [i] = await listInterviews(u);
  const prep = await prepare(u, i!.id, false);
  expect(prep.generator).toBe("question_bank");
  expect(prep.gaps).not.toContain("TypeScript");
  expect(prep.questions.some((q) => q.kind === "project" && q.question.includes("Backend Engineer"))).toBe(true);
  await saveInterview(u, i!.id, { scheduledAt: "2027-02-01T10:00:00.000Z", durationMinutes: 45, location: "Room 1, HQ", notes: null, status: "preparing" });
  expect((await practise(u, i!.id, "Why?", "Because.", false)).feedback).toBeNull();
  const ics = toIcs((await listInterviews(u))[0]!);
  expect(ics).toContain("DTSTART:20270201T100000Z"); expect(ics).toContain("Room 1\\, HQ");
  const d = await dashboard(u);
  expect(d.by.interview).toBe(1); expect(d.next_interview!.company).toBe("Acme Test");
  const second = await ready();
  await skipApplication(u, second.id);
  expect((await getPack(u, second.id)).app.status).toBe("withdrawn");
});
it("lists, matches and saves jobs, and hides one person's data from another", async () => {
  const { id, job } = await ready();
  const other = await newUser(pg);
  await expect(getPack(other, id)).rejects.toMatchObject({ status: 404 });
  await expect(approveApplication(other, id, "x")).rejects.toMatchObject({ status: 404 });
  await expect(updateStatus(other, [id], "offer")).rejects.toMatchObject({ status: 404 });
  expect(await deleteApplications(other, [id])).toBe(0);
  const r = await listJobs(u, { q: "Backend", page: 1 } as never);
  expect(r.jobs[0]!.match.matched).toContain("TypeScript");
  expect((await getJob(u, job.id)).match.score).toBeGreaterThan(0);
  expect(await saveJobs(u, [(await newJob()).id], true)).toBe(1);
});
it("puts the portfolio in the pack only while it's switched on, and prefers the page published here", async () => {
  await updateProfile(u, { portfolio_url: "https://asha.example" });
  boardOpen([...QUESTIONS, { label: "Portfolio", required: false, fields: [{ name: "question_9", type: "input_text", values: [] }] }]);
  const { id } = await ready(), link = async () => { const p = await getPack(u, id); return [p.snapshot.applicant.portfolio, p.answers.find((a) => a.label === "Portfolio")?.answer ?? null]; };
  expect(await link()).toEqual(["https://asha.example", "https://asha.example"]);
  await startPortfolio(u); await publishPortfolio(u, true);
  await editPack(u, id, { includePortfolio: true });
  expect((await link())[0]).toMatch(/\/p\/asha-rao/); expect((await link())[1]).toMatch(/\/p\/asha-rao/);
  await editPack(u, id, { includePortfolio: false });
  expect(await link()).toEqual([null, null]);
});
it("keeps showing what was sent after the resume behind it is edited", async () => {
  const { id } = await ready();
  await approve(id); await work();
  const { submissionId } = await startSubmission(u, id, "manual"), before = await getPack(u, id), r = before.resume!, was = r.content.header.headline;
  expect(before.sent).toBeNull();
  await reportOutcome(u, submissionId, true);
  await saveResume(u, r.id, { title: r.title, template: r.template, version: r.version, content: { ...r.content, header: { ...r.content.header, headline: "Changed afterwards" } } });
  const p = await getPack(u, id);
  expect(p.resume!.content.header.headline).toBe("Changed afterwards");
  expect(p.sent!.resume!.content.header.headline).toBe(was);
});
it("closes a by-hand attempt when the approval behind it is taken back", async () => {
  const { id } = await ready();
  await approve(id); await work();
  await startSubmission(u, id, "manual");
  await undoApproval(u, id);
  expect((await getPack(u, id)).submissions[0]).toMatchObject({ status: "failed", error: "Changed before it was sent" });
  await approve(id); await work();
  const again = await startSubmission(u, id, "manual");
  await reportOutcome(u, again.submissionId, true);
  expect((await getPack(u, id)).app.status).toBe("submitted");
});
