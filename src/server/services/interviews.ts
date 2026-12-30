import "server-only";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { claimText } from "@/lib/documents";
import { questionBank, type Prep } from "@/lib/interview-bank";
import { matchJob } from "@/lib/matching";
import { familyOf } from "@/lib/roles";
import { ask } from "../ai/client";
import { asUser, db } from "../db";
import { notFound } from "../errors";
import { withCredit } from "../ops";
import { json, sql } from "../sql";
import { updateStatus, type AppStatus } from "./applications";
import type { Fact } from "./companies";
import { matchProfile, usableClaims } from "./profile";
import { jobBrief } from "./studio";

export interface Interview { id: string; application_id: string; scheduled_at: string | null; duration_minutes: number; location: string | null; status: "preparing" | "scheduled" | "completed" | "cancelled"; prep: Prep | null; notes: string | null; job_id: string; title: string; company_name: string; company_id: string | null; app_status: AppStatus }
const SELECT = sql`select i.id, i.application_id, i.scheduled_at, i.duration_minutes, i.location, i.status, i.prep, i.notes, j.id as job_id, j.title, j.company_name, j.company_id, a.status as app_status from interviews i join applications a on a.id = i.application_id join jobs j on j.id = a.job_id`;
export const listInterviews = (userId: string) => asUser(userId, (t) => t.all<Interview>(sql`${SELECT} order by i.status in ('completed','cancelled'), i.scheduled_at nulls last, i.created_at desc`));
export async function getInterview(userId: string, id: string) {
  return asUser(userId, async (t) => {
    const interview = await t.one<Interview>(sql`${SELECT} where i.id = ${id}`);
    if (!interview) throw notFound("That interview");
    return { interview, answers: await t.all<{ id: string; question: string; answer: string; feedback: Feedback | null; created_at: string }>(sql`select id, question, answer, feedback, created_at from interview_answers where interview_id = ${id} order by created_at desc`) };
  });
}
/** A first interview moves the application on. After that, each one is another round. */
export async function startInterview(userId: string, applicationId: string) {
  const a = await asUser(userId, (t) => t.one<{ status: string }>(sql`select status from applications where id = ${applicationId}`));
  if (!a) throw notFound("That application");
  if (!["interview", "offer"].includes(a.status)) {
    await updateStatus(userId, [applicationId], "interview");
    const open = await asUser(userId, (t) => t.one<{ id: string }>(sql`select id from interviews where application_id = ${applicationId} and status in ('preparing','scheduled') order by created_at desc limit 1`));
    if (open) return open.id;
  }
  return (await asUser(userId, (t) => t.one<{ id: string }>(sql`insert into interviews (user_id, application_id) values (${userId}, ${applicationId}) returning id`)))!.id;
}
export async function saveInterview(userId: string, id: string, v: { scheduledAt: string | null; durationMinutes: number; location: string | null; notes: string | null; status: Interview["status"] }) {
  const status = v.status === "preparing" && v.scheduledAt ? "scheduled" : v.status;
  if (!(await asUser(userId, (t) => t.one(sql`update interviews set scheduled_at = ${v.scheduledAt}, duration_minutes = ${v.durationMinutes}, location = ${v.location}, notes = ${v.notes}, status = ${status} where id = ${id} returning id`)))) throw notFound("That interview");
}
const prepOut = z.object({ questions: z.array(z.object({ kind: z.enum(["technical", "behavioural", "role", "project", "ask_them"]), question: z.string(), hint: z.string().describe("What a good answer covers, in one sentence"), claim_ids: z.array(z.string()) })) });
export async function prepare(userId: string, id: string, useClaude: boolean) {
  const { interview: i } = await getInterview(userId, id);
  const [job, claims, profile] = await Promise.all([jobBrief(i.job_id), usableClaims(userId), matchProfile(userId)]);
  const co = i.company_id ? await db.one<{ facts: Record<string, Fact> }>(sql`select facts from companies where id = ${i.company_id}`) : null;
  const m = matchJob(profile, { title: job.title, description: job.description, country: null, city: null, workplace: null, employment: null, level: null, salaryMin: null, salaryMax: null, salaryCurrency: null, salaryPeriod: null });
  const gaps = m.missing.filter((x) => x.required).map((x) => x.name).slice(0, 6);
  const companyNotes = Object.entries(co?.facts ?? {}).filter(([k]) => ["description", "industry", "headquarters", "founded", "size"].includes(k)).map(([k, f]) => ({ text: k === "founded" ? `Founded in ${f.value}` : k === "headquarters" ? `Based in ${f.value}` : k === "industry" ? `Works in ${f.value}` : f.value, url: f.url }));
  let prep: Prep = { generator: "question_bank", questions: questionBank(familyOf(job.title), claims.filter((c) => c.kind === "project" || c.kind === "experience"), gaps), companyNotes, gaps };
  if (useClaude) {
    const ids = new Set(claims.map((c) => c.id));
    const r = await withCredit(userId, "ai_documents", `prep:${randomUUID()}`, `Interview preparation for ${job.title}`, ["interview", id], () => ask({
      userId, task: "interview.prepare", schema: prepOut, system: "You prepare someone for a job interview.", trusted: { "Confirmed claims": claims.map((c) => ({ id: c.id, kind: c.kind, text: claimText(c) })) }, untrusted: { "Job advert": `${job.title} at ${job.company_name}\n\n${job.description.slice(0, 12_000)}` },
      instruction: "Write 12 questions this interview is likely to include: four technical or craft questions specific to the advert, three behavioural, three asking the person to explain their own projects or jobs (cite the claim), and two good questions for them to ask. Don't say these are the employer's real questions.",
    }));
    prep = { ...prep, generator: "claude", questions: r.questions.map((q) => ({ kind: q.kind, question: q.question, hint: q.hint, claimIds: q.claim_ids.filter((x) => ids.has(x)) })) };
  }
  await asUser(userId, (t) => t.all(sql`update interviews set prep = ${json(prep)} where id = ${id}`));
  return prep;
}
const feedbackOut = z.object({ works: z.array(z.string()), improve: z.array(z.string()), unsupported: z.array(z.string()).describe("Statements in the answer that the confirmed claims don't back up"), structure: z.enum(["clear", "partly clear", "unclear"]) });
export type Feedback = z.infer<typeof feedbackOut>;
export async function practise(userId: string, id: string, question: string, answer: string, useClaude: boolean): Promise<{ id: string; feedback: Feedback | null }> {
  const claims = await usableClaims(userId);
  await getInterview(userId, id);
  const feedback = useClaude ? await withCredit(userId, "ai_documents", `practice:${randomUUID()}`, "Feedback on a practice answer", ["interview", id], () => ask({
    userId, task: "interview.feedback", effort: "low", schema: feedbackOut, system: "You give brief, specific feedback on practice interview answers.", trusted: { "Confirmed claims": claims.map((c) => ({ id: c.id, text: claimText(c) })) }, untrusted: { Question: question, Answer: answer },
    instruction: "Give up to three things that work and up to three to improve, each one sentence and about this answer. List anything stated as fact about the person that the claims don't support.",
  })) : null;
  const r = await asUser(userId, (t) => t.one<{ id: string }>(sql`insert into interview_answers (user_id, interview_id, question, answer, feedback) values (${userId}, ${id}, ${question}, ${answer}, ${feedback ? json(feedback) : null}) returning id`));
  return { id: r!.id, feedback };
}
const esc = (s: string) => s.replace(/\\/g, "\\\\").replace(/\r?\n/g, "\\n").replace(/([,;])/g, "\\$1");
const stamp = (d: Date) => d.toISOString().replace(/[-:]|\.\d{3}/g, "");
export function toIcs(i: Interview): string {
  const start = new Date(i.scheduled_at!);
  return ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Proof First//EN", "BEGIN:VEVENT", `UID:${i.id}@proof-first`, `DTSTAMP:${stamp(new Date())}`, `DTSTART:${stamp(start)}`, `DTEND:${stamp(new Date(start.getTime() + i.duration_minutes * 60_000))}`, `SUMMARY:${esc(`Interview: ${i.title} at ${i.company_name}`)}`, ...(i.location ? [`LOCATION:${esc(i.location)}`] : []), "END:VEVENT", "END:VCALENDAR", ""]
    .map((l) => l.replace(/(.{70})(?=.)/gu, "$1\r\n ")).join("\r\n");
}
