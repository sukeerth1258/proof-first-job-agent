import "server-only";
import { z } from "zod";
import { claimText, type LetterContent, type ResumeContent } from "@/lib/documents";
import { answerFor, slotFor, type Facts } from "@/lib/form-map";
import { checkText, describe } from "@/lib/guard";
import type { JobQuestion } from "@/lib/jobs";
import { letterWarnings, resumeWarnings, type Warning } from "@/lib/checks";
import { countryName } from "@/lib/places";
import type { Counts } from "@/lib/stages";
import { domainOf } from "@/lib/text";
import { ask } from "../ai/client";
import { hashJson } from "../crypto";
import { asUser, db, transaction, type Tx } from "../db";
import { env, isConfigured } from "../env";
import { AppError, badRequest, conflict, notFound, ProviderError } from "../errors";
import { assertNotStopped, audit, charge, config, notify, refund } from "../ops";
import { enqueue } from "../queue";
import { array, json, sql } from "../sql";
import { recheckJob } from "./jobs";
import { getProfile, usableClaims, yearsFrom, type UsableClaim } from "./profile";
import { assembleFor, getLetter, getResume, jobBrief, tailorFor, writeLetter } from "./studio";

export const STATUSES = ["saved", "preparing", "ready_for_review", "approved", "submitted", "confirmation_pending", "application_failed", "interview", "rejected", "offer", "withdrawn"] as const;
export type AppStatus = (typeof STATUSES)[number];
export interface AppRow { id: string; job_id: string; status: AppStatus; title: string; company_name: string; company_id: string | null; location: string | null; apply_url: string; url: string; source_id: string; board_token: string | null; verification_status: string; resume_id: string | null; cover_letter_id: string | null; contact_id: string | null; include_portfolio: boolean; prepare_error: string | null; submitted_at: string | null; created_at: string; updated_at: string }
const APP = sql`select a.id, a.job_id, a.status, j.title, j.company_name, j.company_id, j.location, j.apply_url, j.url, j.source_id, j.board_token, j.verification_status, a.resume_id, a.cover_letter_id, a.contact_id, a.include_portfolio, a.prepare_error, a.submitted_at, a.created_at, a.updated_at
  from applications a join jobs j on j.id = a.job_id`;
export interface Answer { id: string; field_name: string; label: string; field_type: JobQuestion["type"]; required: boolean; options: JobQuestion["options"]; answer: string | null; source: "profile" | "claims" | "claude" | "user" | "missing"; position: number }
export type SubmissionStatus = "prepared" | "form_opened" | "form_filled" | "submit_pressed" | "confirmed" | "failed" | "manual_action_required";
export interface Submission { id: string; method: "employer_api" | "extension" | "manual"; status: SubmissionStatus; application_url: string; external_application_id: string | null; confirmation_source: "employer_api" | "page_detected" | "user_reported" | null; confirmation_detail: string | null; error: string | null; created_at: string; submitted_at: string | null; confirmed_at: string | null }

export const listApplications = (userId: string, statuses?: AppStatus[]) => asUser(userId, (t) => t.all<AppRow>(sql`${APP} where ${statuses ? sql`a.status = any(${array(statuses)})` : sql`true`} order by a.updated_at desc limit 500`));

async function setStatus(t: Tx, userId: string, id: string, to: AppStatus, o: { type?: string; body?: string } = {}) {
  const from = await t.one<{ status: AppStatus }>(sql`select status from applications where id = ${id} and user_id = ${userId} for update`);
  if (!from) throw notFound("That application");
  await t.all(sql`update applications set status = ${to} ${to === "submitted" ? sql`, submitted_at = coalesce(submitted_at, now())` : sql``} where id = ${id}`);
  if (from.status !== to || o.body) await t.all(sql`insert into application_events (user_id, application_id, type, from_status, to_status, body) values (${userId}, ${id}, ${o.type ?? "status"}, ${from.status}, ${to}, ${o.body ?? null})`);
}

/* ------------------------------------------------------------ preparing */

export async function requestPrepare(userId: string, jobIds: string[]): Promise<{ started: number; skipped: string[] }> {
  await assertNotStopped(userId);
  const skipped: string[] = [];
  let started = 0;
  for (const jobId of jobIds) {
    await transaction(async (t) => {
      const j = await t.one<{ title: string; company_name: string; verification_status: string }>(sql`select title, company_name, verification_status from jobs where id = ${jobId}`);
      if (!j) return;
      const label = `${j.title} at ${j.company_name}`;
      if (["closed", "expired", "suspicious"].includes(j.verification_status)) return void skipped.push(`${label}: the vacancy is ${j.verification_status}.`);
      await t.all(sql`insert into applications (user_id, job_id) values (${userId}, ${jobId}) on conflict (user_id, job_id) do nothing`);
      const a = (await t.one<{ id: string; status: AppStatus }>(sql`select id, status from applications where user_id = ${userId} and job_id = ${jobId} for update`))!;
      if (!["saved", "application_failed", "withdrawn"].includes(a.status)) return void skipped.push(`${label}: already in progress.`);
      if (await t.one(sql`select 1 from application_submissions where application_id = ${a.id} and status in ('confirmed','submit_pressed')`)) return void skipped.push(`${label}: you've already applied.`);
      // One credit covers an application however often it's prepared, unless that credit was returned.
      await charge(userId, "application_packs", `pack:${a.id}`, `Application pack: ${label}`.slice(0, 200), ["application", a.id], t);
      await t.all(sql`update applications set prepare_error = null where id = ${a.id}`);
      await setStatus(t, userId, a.id, "preparing");
      await enqueue("prepare_application", { applicationId: a.id }, { userId, key: `prepare:${a.id}`, priority: 5, maxAttempts: 3 }, t);
      started++;
    });
  }
  return { started, skipped };
}
/** The page they've published here, or else the one in their profile. */
async function portfolioLink(userId: string, own: string | null) {
  const p = await db.one<{ slug: string }>(sql`select slug from portfolios where user_id = ${userId} and published`);
  return p ? `${env().APP_URL.replace(/\/$/, "")}/p/${p.slug}` : own;
}
async function factsFor(userId: string, claims: UsableClaim[], jobCountry: string | null, withPortfolio: boolean): Promise<Facts> {
  const { profile: p, preferences: f } = await getProfile(userId);
  const now = claims.find((c) => c.kind === "experience" && c.data.current);
  return { ...p, portfolio_url: withPortfolio ? await portfolioLink(userId, p.portfolio_url) : null, salary: f.salary_min ? `${f.salary_currency} ${f.salary_min.toLocaleString("en-IN")} per year` : null, needsSponsorship: f.needs_visa_sponsorship, years: f.years_experience ?? yearsFrom(claims), currentCompany: now?.data.organisation ?? null, currentTitle: now?.title ?? null, countryName: countryName(p.country), jobCountry };
}
const answersOut = z.object({ answers: z.array(z.object({ index: z.number().int(), answer: z.string().nullable().describe("Null when the claims don't answer it"), claim_ids: z.array(z.string()) })) });

export async function prepareApplication(id: string, lastAttempt: boolean) {
  const a = await db.one<{ user_id: string; job_id: string; status: string; resume_id: string | null; cover_letter_id: string | null }>(sql`select user_id, job_id, status, resume_id, cover_letter_id from applications where id = ${id}`);
  if (a?.status !== "preparing") return;
  const userId = a.user_id, notes: string[] = [];
  const back = async (why: string) => {
    const refunded = await refund(userId, `pack:${id}`, why);
    await transaction(async (t) => { await t.all(sql`update applications set prepare_error = ${why} where id = ${id}`); await setStatus(t, userId, id, "saved", { type: "system", body: `${why}${refunded ? " Your credit was returned." : ""}` }); });
    await notify(userId, { kind: "application", title: "We stopped preparing an application", body: `${why}${refunded ? " Your credit was returned." : ""}`, href: `/applications/${id}` });
  };
  try {
    const check = await recheckJob(a.job_id, id);
    if (["closed", "expired", "suspicious"].includes(check.status)) return await back(check.reasons.find((r) => r.effect === "against")?.text ?? "The vacancy is no longer open.");
    const claims = await usableClaims(userId);
    if (!claims.length) return await back("You have no confirmed claims yet. Confirm some in your Proof Vault and try again.");
    const claude = isConfigured("anthropic");

    // Each finished piece is stored straight away, so a retry carries on instead of paying twice.
    if (!a.resume_id) {
      let resumeId: string;
      try { resumeId = claude ? (await tailorFor(userId, a.job_id, { included: true })).id : await assembleFor(userId, a.job_id); }
      catch (e) {
        if (!(e instanceof AppError)) throw e;
        notes.push(`${e.message} We built the resume from your own wording instead.`);
        resumeId = await assembleFor(userId, a.job_id);
      }
      await db.all(sql`update applications set resume_id = ${resumeId} where id = ${id}`);
    }
    if (!a.cover_letter_id) {
      if (claude) {
        try { await db.all(sql`update applications set cover_letter_id = ${(await writeLetter(userId, a.job_id, { included: true })).id} where id = ${id}`); }
        catch (e) { if (!(e instanceof AppError)) throw e; notes.push(e.message); }
      } else notes.push("Claude isn't connected, so there's no tailored cover letter. You can write one yourself.");
    }
    await prepareAnswers(userId, id, claims, notes);
    const contact = await db.one<{ id: string }>(sql`select c.id from contacts c join jobs j on j.company_id = c.company_id where c.user_id = ${userId} and j.id = ${a.job_id} order by c.relevance_tier nulls last, c.confidence desc limit 1`);
    await transaction(async (t) => {
      await t.all(sql`update applications set contact_id = coalesce(contact_id, ${contact?.id ?? null}), prepare_error = ${notes.join(" ") || null} where id = ${id} and status = 'preparing'`);
      await setStatus(t, userId, id, "ready_for_review");
    });
    const j = await jobBrief(a.job_id);
    await notify(userId, { kind: "application", title: `${j.title} at ${j.company_name} is ready to review`, body: "Check it, fill any gaps, then approve or skip it.", href: `/approvals` });
  } catch (e) {
    if (lastAttempt || (e instanceof ProviderError && !e.retryable)) await back(e instanceof ProviderError || e instanceof AppError ? e.message : "Something went wrong while preparing it.");
    throw e;
  }
}

async function prepareAnswers(userId: string, id: string, claims: UsableClaim[], notes: string[]) {
  const j = (await db.one<{ job_id: string; title: string; company_name: string; description: string; country: string | null; questions: JobQuestion[] | null; include_portfolio: boolean }>(sql`select a.job_id, a.include_portfolio, j.title, j.company_name, j.description, j.country, j.questions from applications a join jobs j on j.id = a.job_id where a.id = ${id}`))!;
  if (!j.questions) { notes.push("This employer doesn't publish its form, so its questions will only appear on the page itself."); return; }
  const facts = await factsFor(userId, claims, j.country, j.include_portfolio);
  const rows = j.questions.map((q, position) => {
    const { slot, answer } = answerFor(q, facts);
    return { q, position, slot, answer, source: answer === null ? "missing" : "profile", claimIds: [] as string[] };
  }).filter((r) => r.q.type !== "file");
  const open = rows.filter((r) => r.answer === null && r.slot === "other" && (r.q.type === "text" || r.q.type === "textarea")).slice(0, 12);
  if (open.length && isConfigured("anthropic")) {
    const map = new Map(claims.map((c) => [c.id, { id: c.id, text: claimText(c) }])), advert = `${j.title} at ${j.company_name}\n\n${j.description.slice(0, 8000)}`;
    try {
      const r = await ask({
        userId, task: "application.answers", schema: answersOut, system: "You draft answers to an employer's application questions for the applicant to check.",
        trusted: { "Confirmed claims": claims.map((c) => ({ id: c.id, kind: c.kind, text: claimText(c) })) }, untrusted: { Questions: open.map((o, i) => `${i}. ${o.q.label}`).join("\n"), "Job advert": advert },
        instruction: "Answer each question in the applicant's voice, in one to four sentences, using only the claims. Cite them in claim_ids. Return null for anything the claims don't answer, and for opinions, motives, availability, legal status or personal details: the applicant answers those.",
      });
      for (const x of r.answers) {
        const row = open[x.index];
        if (!row || !x.answer?.trim()) continue;
        if (checkText(x.answer, x.claim_ids, map, "", { requireClaim: true }).length) continue;
        Object.assign(row, { answer: x.answer.trim(), source: "claude", claimIds: x.claim_ids });
      }
    } catch (e) { if (!(e instanceof AppError || e instanceof ProviderError)) throw e; notes.push("We couldn't draft answers to the longer questions."); }
  }
  await transaction(async (t) => {
    for (const r of rows) await t.all(sql`insert into application_answers (user_id, application_id, field_name, label, field_type, required, options, answer, source, claim_ids, position)
      values (${userId}, ${id}, ${r.q.name}, ${r.q.label.slice(0, 2000)}, ${r.q.type}, ${r.q.required}, ${json(r.q.options)}, ${r.answer}, ${r.source}, ${array(r.claimIds, "uuid")}, ${r.position})
      on conflict (application_id, field_name) do update set label = excluded.label, field_type = excluded.field_type, required = excluded.required, options = excluded.options, position = excluded.position,
        answer = case when application_answers.source = 'user' then application_answers.answer else excluded.answer end, source = case when application_answers.source = 'user' then 'user' else excluded.source end, claim_ids = excluded.claim_ids`);
    await t.all(sql`delete from application_answers where application_id = ${id} and not (field_name = any(${array(rows.map((r) => r.q.name))}))`);
  });
}

/* ------------------------------------------------------------- reviewing */

export type Snapshot = {
  job: { id: string; title: string; company: string; applyUrl: string; source: string; board: string | null }; applicant: { name: string; email: string | null; phone: string | null; linkedin: string | null; github: string | null; portfolio: string | null; location: string };
  resume: { id: string; version: number; template: string; content: ResumeContent } | null; letter: { id: string; version: number; paragraphs: LetterContent } | null; answers: { name: string; label: string; type: string; value: string | null; /** What the person sees: the option's wording, not its ID. */ shown: string | null }[];
};
export interface Proof { id: string; claim: string; type: "url" | "file" | "github_repo" | "note"; title: string; url: string | null; document_id: string | null; note: string | null; check_status: "unchecked" | "supports" | "reachable" | "unreachable" }
/** Every claim a resume or letter leans on. */
const cited = (r: ResumeContent | undefined, l: LetterContent | undefined) => [...new Set([
  ...(r ? [...r.summary.claimIds, ...r.skills.flatMap((s) => s.claimIds), ...r.sections.flatMap((s) => s.items.flatMap((i) => [i.claimId, ...i.bullets.flatMap((b) => b.claimIds)]))] : []), ...(l ?? []).flatMap((p) => p.claimIds),
].filter((x): x is string => !!x && UUID.test(x)))];
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
export interface Pack {
  app: AppRow; resume: Awaited<ReturnType<typeof getResume>> | null; letter: Awaited<ReturnType<typeof getLetter>> | null; answers: Answer[]; blockers: string[]; warnings: Warning[]; snapshot: Snapshot; hash: string;
  /** Links, files and notes behind the claims this resume and letter use. For the person: none of it is sent by itself. */ proof: Proof[];
  /** What actually went to the employer, kept as it was. Later edits to a resume don't change it. */ sent: Snapshot | null;
  approval: { id: string; decided_at: string; effective_at: string; current: boolean } | null; submissions: Submission[]; events: { id: string; type: string; from_status: string | null; to_status: string | null; body: string | null; created_at: string }[]; methods: { employerApi: boolean; extension: boolean }; formKnown: boolean;
}
const EXTENSION_HOSTS = ["boards.greenhouse.io", "job-boards.greenhouse.io", "job-boards.eu.greenhouse.io", "jobs.lever.co", "jobs.eu.lever.co", "jobs.ashbyhq.com"];
export const shownAnswer = (a: Pick<Answer, "answer" | "options">) => a.answer && a.options.length ? a.answer.split("\n").map((v) => a.options.find((o) => o.value === v)?.label ?? v).join("\n") : a.answer;
/** Where the extension can really open the form. Employers who embed it on their own site use the hosted copy. */
export function formUrl(a: Pick<AppRow, "source_id" | "board_token" | "apply_url">, externalId: string): string {
  if (a.source_id === "greenhouse" && !EXTENSION_HOSTS.includes(domainOf(a.apply_url) ?? "")) return `https://job-boards.greenhouse.io/embed/job_app?for=${encodeURIComponent(a.board_token ?? "")}&token=${encodeURIComponent(externalId.split(":")[1] ?? "")}`;
  return a.apply_url;
}

export async function getPack(userId: string, id: string): Promise<Pack> {
  const app = await asUser(userId, (t) => t.one<AppRow & { external_id: string; questions: unknown; description: string }>(sql`select x.*, j.external_id, j.questions, j.description from (${APP}) x join jobs j on j.id = x.job_id where x.id = ${id}`));
  if (!app) throw notFound("That application");
  const [resume, letter, { profile }, claims, rest, api] = await Promise.all([
    app.resume_id ? getResume(userId, app.resume_id) : null, app.cover_letter_id ? getLetter(userId, app.cover_letter_id) : null, getProfile(userId), usableClaims(userId),
    asUser(userId, async (t) => ({
      answers: await t.all<Answer>(sql`select id, field_name, label, field_type, required, options, answer, source, position from application_answers where application_id = ${id} order by position`),
      approval: await t.one<{ id: string; decided_at: string; effective_at: string; snapshot_hash: string }>(sql`select id, decided_at, effective_at, snapshot_hash from approvals where subject_type = 'application' and subject_id = ${id} and revoked_at is null`),
      submissions: await t.all<Submission>(sql`select id, method, status, application_url, external_application_id, confirmation_source, confirmation_detail, error, created_at, submitted_at, confirmed_at from application_submissions where application_id = ${id} order by created_at desc`),
      sent: await t.one<{ snapshot: Snapshot }>(sql`select snapshot from application_submissions where application_id = ${id} and status in ('submit_pressed','confirmed') order by created_at desc limit 1`),
      events: await t.all<Pack["events"][number]>(sql`select id, type, from_status, to_status, body, created_at from application_events where application_id = ${id} order by created_at desc limit 100`),
    })),
    db.one(sql`select 1 from employer_api_credentials where source_id = ${app.source_id} and board_token = ${app.board_token} and enabled`),
  ]);
  const claimIds = cited(resume?.content, letter?.paragraphs);
  const proof = claimIds.length ? await asUser(userId, (t) => t.all<Proof>(sql`select e.id, c.title as claim, e.type, e.title, e.url, e.document_id, e.note, e.check_status from evidence e join claims c on c.id = e.claim_id where e.claim_id = any(${array(claimIds, "uuid")}) order by c.title, e.created_at`)) : [];
  const url = formUrl(app, app.external_id), portfolio = app.include_portfolio ? await portfolioLink(userId, profile.portfolio_url) : null;
  const snapshot: Snapshot = {
    job: { id: app.job_id, title: app.title, company: app.company_name, applyUrl: url, source: app.source_id, board: app.board_token },
    applicant: { name: profile.full_name, email: profile.contact_email, phone: profile.phone, linkedin: profile.linkedin_url, github: profile.github_url, portfolio, location: [profile.city, countryName(profile.country)].filter(Boolean).join(", ") },
    resume: resume && { id: resume.id, version: resume.version, template: resume.template, content: resume.content }, letter: letter && { id: letter.id, version: letter.version, paragraphs: letter.paragraphs },
    answers: rest.answers.map((a) => ({ name: a.field_name, label: a.label, type: a.field_type, value: a.answer, shown: shownAnswer(a) })),
  };
  const warnings = [...(resume ? resumeWarnings(resume.content, claims) : []), ...(letter ? letterWarnings(letter.paragraphs, claims, `${app.title}\n${app.company_name}\n${app.description}`) : [])];
  const blockers: string[] = [];
  if (!resume) blockers.push("Choose a resume.");
  if (!profile.full_name || !profile.contact_email) blockers.push("Add your name and email address to your profile.");
  // Consent boxes and personal questions are answered on the employer's page, where their wording can be read in full.
  const gaps = rest.answers.filter((a) => a.required && !a.answer?.trim() && !["sensitive", "consent"].includes(slotFor({ name: a.field_name, label: a.label, type: a.field_type })));
  if (gaps.length) blockers.push(`Answer ${gaps.length} required question${gaps.length === 1 ? "" : "s"}.`);
  if (warnings.length) blockers.push(`Fix ${warnings.length} line${warnings.length === 1 ? "" : "s"} your claims don't support.`);
  if (["closed", "expired", "suspicious"].includes(app.verification_status)) blockers.push(`The vacancy is ${app.verification_status}.`);
  const hash = hashJson(snapshot);
  return {
    app, resume, letter, answers: rest.answers, blockers, warnings, snapshot, hash, proof, sent: rest.sent?.snapshot ?? null, submissions: rest.submissions, events: rest.events, formKnown: !!app.questions,
    approval: rest.approval ? { id: rest.approval.id, decided_at: rest.approval.decided_at, effective_at: rest.approval.effective_at, current: rest.approval.snapshot_hash === hash } : null,
    methods: { employerApi: !!api, extension: EXTENSION_HOSTS.includes(domainOf(url) ?? "") },
  };
}

/** Any edit after approval withdraws it: what was approved is no longer what would be sent. */
async function reopen(t: Tx, userId: string, id: string) {
  if (await t.one(sql`select 1 from application_submissions where application_id = ${id} and status in ('submit_pressed','confirmed')`)) throw conflict("already_submitted", "This application has already gone to the employer, so it can't be changed.");
  await t.all(sql`update approvals set revoked_at = now() where user_id = ${userId} and subject_type = 'application' and subject_id = ${id} and revoked_at is null`);
  await t.all(sql`update application_submissions set status = 'failed', error = 'Changed before it was sent' where application_id = ${id} and status in ('prepared','form_opened','form_filled','manual_action_required')`);
  const a = await t.one<{ status: AppStatus }>(sql`select status from applications where id = ${id} and user_id = ${userId}`);
  if (!a) throw notFound("That application");
  if (a.status === "approved") await setStatus(t, userId, id, "ready_for_review");
}
export async function saveAnswer(userId: string, appId: string, answerId: string, value: string | null) {
  await transaction(async (t) => {
    const a = await t.one<{ options: JobQuestion["options"]; field_type: string }>(sql`select options, field_type from application_answers where id = ${answerId} and application_id = ${appId} and user_id = ${userId}`);
    if (!a) throw notFound("That question");
    if (value && a.options.length && a.field_type === "select" && !a.options.some((o) => o.value === value)) throw badRequest("Pick one of the employer's options.");
    await reopen(t, userId, appId);
    await t.all(sql`update application_answers set answer = ${value?.trim() || null}, source = ${value?.trim() ? "user" : "missing"} where id = ${answerId}`);
  });
}
export async function editPack(userId: string, id: string, v: { resumeId?: string; letterId?: string | null; contactId?: string | null; includePortfolio?: boolean }) {
  if (v.resumeId) await getResume(userId, v.resumeId);
  if (v.letterId) await getLetter(userId, v.letterId);
  const link = v.includePortfolio ? await portfolioLink(userId, (await getProfile(userId)).profile.portfolio_url) : null;
  await transaction(async (t) => {
    await reopen(t, userId, id);
    // The form's own portfolio question follows the choice, unless they typed an answer themselves.
    if (v.includePortfolio !== undefined) for (const a of await t.all<{ id: string; field_name: string; label: string; field_type: JobQuestion["type"] }>(sql`select id, field_name, label, field_type from application_answers where application_id = ${id} and user_id = ${userId} and source <> 'user'`))
      if (slotFor({ name: a.field_name, label: a.label, type: a.field_type }) === "portfolio") await t.all(sql`update application_answers set answer = ${link}, source = ${link ? "profile" : "missing"} where id = ${a.id}`);
    await t.all(sql`update applications set resume_id = ${v.resumeId === undefined ? sql`resume_id` : v.resumeId}, cover_letter_id = ${v.letterId === undefined ? sql`cover_letter_id` : v.letterId}, contact_id = ${v.contactId === undefined ? sql`contact_id` : v.contactId},
      include_portfolio = ${v.includePortfolio === undefined ? sql`include_portfolio` : v.includePortfolio} where id = ${id} and user_id = ${userId}`);
  });
}

export async function approveApplication(userId: string, id: string, hash: string): Promise<{ approvalId: string; undoUntil: string }> {
  await assertNotStopped(userId);
  const p = await getPack(userId, id);
  if (!["ready_for_review", "application_failed"].includes(p.app.status)) throw conflict("wrong_status", "This application isn't waiting for your review.");
  if (p.hash !== hash) throw conflict("changed", "Something changed since you opened this. Check it again before approving.");
  if (p.blockers.length) throw badRequest(p.blockers.join(" "));
  const seconds = await config("approval_undo_seconds", 10);
  return transaction(async (t) => {
    await t.all(sql`update approvals set revoked_at = now() where user_id = ${userId} and subject_type = 'application' and subject_id = ${id} and revoked_at is null`);
    const a = await t.one<{ id: string; effective_at: string }>(sql`insert into approvals (user_id, subject_type, subject_id, decision, snapshot, snapshot_hash, effective_at)
      values (${userId}, 'application', ${id}, 'approved', ${json(p.snapshot)}, ${p.hash}, now() + make_interval(secs => ${seconds}::int)) returning id, effective_at`);
    await setStatus(t, userId, id, "approved");
    await audit("user", "application.approved", { userId, subject: ["application", id], detail: { hash: p.hash } }, t);
    return { approvalId: a!.id, undoUntil: a!.effective_at };
  });
}
export async function undoApproval(userId: string, id: string) {
  await transaction(async (t) => { await reopen(t, userId, id); await audit("user", "application.approval_undone", { userId, subject: ["application", id] }, t); });
}
export async function skipApplication(userId: string, id: string) {
  const p = await getPack(userId, id);
  await transaction(async (t) => {
    await reopen(t, userId, id);
    await t.all(sql`insert into approvals (user_id, subject_type, subject_id, decision, snapshot, snapshot_hash, revoked_at) values (${userId}, 'application', ${id}, 'skipped', ${json(p.snapshot)}, ${p.hash}, now())`);
    await setStatus(t, userId, id, "withdrawn", { body: "You skipped this one." });
    await audit("user", "application.skipped", { userId, subject: ["application", id] }, t);
  });
}

/* ------------------------------------------------------------ submitting */

/** The live approval, if it's past its undo window and still matches what would be sent. */
async function liveApproval(userId: string, id: string) {
  const p = await getPack(userId, id);
  if (!p.approval) throw conflict("not_approved", "Approve this application first.");
  if (!p.approval.current) throw conflict("changed", "This changed after you approved it. Review and approve it again.");
  const early = Date.parse(p.approval.effective_at) - Date.now();
  // Clocks differ a little between a browser and here, so the last moment is waited out rather than refused.
  if (early > 0 && early <= 2000) await new Promise((r) => setTimeout(r, early));
  else if (early > 0) throw conflict("undo_window", "You can still undo this approval. Give it a few seconds.");
  return p;
}
export async function startSubmission(userId: string, id: string, method: Submission["method"]): Promise<{ submissionId: string; url: string }> {
  await assertNotStopped(userId);
  const p = await liveApproval(userId, id);
  if (method === "employer_api" && !p.methods.employerApi) throw badRequest("This employer hasn't given us direct access.");
  if (method === "extension" && !p.methods.extension) throw badRequest("The extension doesn't support this employer's site. Apply on their page instead.");
  const check = await recheckJob(p.app.job_id);
  if (["closed", "expired"].includes(check.status)) throw conflict("job_closed", "The employer has closed this vacancy, so nothing was sent.");
  const status: SubmissionStatus = method === "manual" ? "manual_action_required" : "prepared";
  const s = await transaction(async (t) => {
    await t.one(sql`select id from applications where id = ${id} and user_id = ${userId} for update`);
    if (await t.one(sql`select 1 from application_submissions where application_id = ${id} and status in ('confirmed','submit_pressed')`)) throw conflict("already_submitted", "You've already sent this application.");
    await t.all(sql`update application_submissions set status = 'failed', error = 'Replaced by a new attempt' where application_id = ${id} and status in ('prepared','form_opened','form_filled','manual_action_required')`);
    const r = await t.one<{ id: string }>(sql`insert into application_submissions (user_id, application_id, approval_id, method, status, application_url, snapshot) values (${userId}, ${id}, ${p.approval!.id}, ${method}, ${status}, ${p.snapshot.job.applyUrl}, ${json(p.snapshot)}) returning id`);
    // Never retried automatically: a second attempt could apply twice.
    if (method === "employer_api") await enqueue("submit_via_api", { submissionId: r!.id }, { userId, key: `submit:${r!.id}`, priority: 1, maxAttempts: 1 }, t);
    await audit("user", "submission.started", { userId, subject: ["submission", r!.id], detail: { method } }, t);
    return r!;
  });
  return { submissionId: s.id, url: p.snapshot.job.applyUrl };
}

const RANK: Record<SubmissionStatus, number> = { manual_action_required: 0, prepared: 0, form_opened: 1, form_filled: 2, submit_pressed: 3, confirmed: 4, failed: 4 };
/** The one place a submission moves. "Submitted" is only ever reached through "confirmed". */
export async function moveSubmission(userId: string, submissionId: string, to: SubmissionStatus, o: { source?: Submission["confirmation_source"]; detail?: string; externalId?: string | null; error?: string; filled?: unknown; actor?: "extension" | "system" | "user" } = {}) {
  const moved = await transaction(async (t) => {
    const s = await t.one<{ status: SubmissionStatus; application_id: string; title: string; company_name: string }>(sql`select s.status, s.application_id, j.title, j.company_name from application_submissions s join applications a on a.id = s.application_id join jobs j on j.id = a.job_id where s.id = ${submissionId} and s.user_id = ${userId} for update of s`);
    if (!s) throw notFound("That submission");
    if (s.status === "confirmed") return null;
    // A late confirmation may still correct a failure; nothing else moves backwards.
    if (to !== "confirmed" && (s.status === "failed" || RANK[to] < RANK[s.status])) return null;
    if (to === "failed" && s.status === "submit_pressed" && o.actor === "extension") to = "submit_pressed";
    if (to === "confirmed" && !o.source) throw new Error("A confirmation needs a source");
    await t.all(sql`update application_submissions set status = ${to}, submitted_at = case when ${to} in ('submit_pressed','confirmed') then coalesce(submitted_at, now()) else submitted_at end,
      confirmed_at = case when ${to} = 'confirmed' then now() else confirmed_at end, confirmation_source = ${to === "confirmed" ? o.source : null}, confirmation_detail = coalesce(${o.detail?.slice(0, 1000) ?? null}, confirmation_detail),
      external_application_id = coalesce(${o.externalId ?? null}, external_application_id), error = ${o.error?.slice(0, 1000) ?? null}, filled_fields = coalesce(${o.filled ? json(o.filled) : null}, filled_fields) where id = ${submissionId}`);
    const app: Partial<Record<SubmissionStatus, AppStatus>> = { submit_pressed: "confirmation_pending", confirmed: "submitted", failed: "application_failed" };
    const next = app[to];
    if (next) await setStatus(t, userId, s.application_id, next, { type: "submission", body: to === "confirmed" ? (o.source === "user_reported" ? "You told us you applied." : o.detail ?? "The employer's site confirmed it.") : o.error ?? undefined });
    await audit(o.actor ?? "system", `submission.${to}`, { userId, subject: ["submission", submissionId], detail: { source: o.source, error: o.error } }, t);
    return { ...s, to };
  });
  if (moved && (moved.to === "confirmed" || moved.to === "failed")) await notify(userId, { kind: "submission", title: moved.to === "confirmed" ? `Applied to ${moved.title} at ${moved.company_name}` : `Your application to ${moved.company_name} didn't go through`, body: moved.to === "confirmed" ? (o.source === "user_reported" ? "Recorded as you reported it." : "The employer's site confirmed it.") : o.error ?? "", href: `/applications/${moved.application_id}`, dedupeKey: `sub:${submissionId}:${moved.to}` });
}
export async function reportOutcome(userId: string, submissionId: string, applied: boolean, detail?: string) {
  if (applied) return moveSubmission(userId, submissionId, "confirmed", { source: "user_reported", detail: detail || undefined, actor: "user" });
  const s = await db.one<{ status: SubmissionStatus }>(sql`select status from application_submissions where id = ${submissionId} and user_id = ${userId}`);
  if (!s) throw notFound("That submission");
  await moveSubmission(userId, submissionId, "failed", { error: "You told us it didn't go through.", actor: "user" });
}

/* ------------------------------------------------------------- tracking */

export interface TrackRow extends AppRow { note: string | null; interview_id: string | null; interview_at: string | null; follow_at: string | null; replied_at: string | null }
const LONGEST = 200;
export const countStatuses = async (userId: string): Promise<Counts> => Object.fromEntries((await asUser(userId, (t) => t.all<{ status: AppStatus; n: number }>(sql`select status, count(*)::int as n from applications group by status`))).map((r) => [r.status, r.n]));
/** Each application with what's next for it: an interview, a reminder, a reply, or the last thing written about it. */
export async function track(userId: string, o: { statuses?: readonly AppStatus[]; q?: string } = {}): Promise<{ rows: TrackRow[]; more: boolean }> {
  const q = o.q ? `%${o.q.replace(/[\\%_]/g, "\\$&")}%` : null;
  const rows = await asUser(userId, (t) => t.all<TrackRow>(sql`select x.*, i.id as interview_id, i.scheduled_at as interview_at, f.due_at as follow_at,
      (select body from application_events e where e.application_id = x.id and e.body is not null and e.type in ('note','status') order by e.created_at desc limit 1) as note, (select max(replied_at) from sent_emails s where s.application_id = x.id) as replied_at
    from (${APP} where ${o.statuses ? sql`a.status = any(${array([...o.statuses])})` : sql`true`} ${q ? sql`and (j.title ilike ${q} or j.company_name ilike ${q})` : sql``}) x
    left join lateral (select id, scheduled_at from interviews where application_id = x.id and status in ('preparing','scheduled') order by scheduled_at nulls last limit 1) i on true
    left join lateral (select due_at from follow_ups where application_id = x.id and status in ('scheduled','due','drafted') order by due_at limit 1) f on true
    order by x.updated_at desc limit ${LONGEST + 1}`));
  return { rows: rows.slice(0, LONGEST), more: rows.length > LONGEST };
}

const USER_STATUSES: AppStatus[] = ["interview", "rejected", "offer", "withdrawn", "saved"];
export async function updateStatus(userId: string, ids: string[], to: AppStatus, note?: string): Promise<number> {
  if (!USER_STATUSES.includes(to)) throw badRequest(to === "submitted" ? "We mark an application as submitted once it's confirmed. Use “I applied” on the application to report it yourself." : "That status is set automatically.");
  await transaction(async (t) => {
    for (const id of ids) {
      if (to === "saved" || to === "withdrawn") {
        const pressed = await t.one(sql`select 1 from application_submissions where application_id = ${id} and status in ('submit_pressed','confirmed')`);
        if (to === "saved" && pressed) throw conflict("already_submitted", "An application you've sent can't go back to saved.");
        if (!pressed) await reopen(t, userId, id);
      }
      await setStatus(t, userId, id, to, { body: note });
    }
    await audit("user", "application.status", { userId, detail: { ids, to } }, t);
  });
  if (to === "interview") for (const id of ids) await db.all(sql`insert into interviews (user_id, application_id) select ${userId}, ${id} where not exists (select 1 from interviews where application_id = ${id} and status in ('preparing','scheduled'))`);
  return ids.length;
}
export async function addNote(userId: string, id: string, body: string) {
  if (!(await asUser(userId, (t) => t.one(sql`select 1 from applications where id = ${id}`)))) throw notFound("That application");
  await db.all(sql`insert into application_events (user_id, application_id, type, body) values (${userId}, ${id}, 'note', ${body})`);
}
export async function deleteApplications(userId: string, ids: string[]) {
  if (await db.one(sql`select 1 from application_submissions where user_id = ${userId} and application_id = any(${array(ids, "uuid")}) and status = 'submit_pressed'`)) throw conflict("in_flight", "One of these is still waiting for the employer's confirmation. Settle that first.");
  // The audit log keeps the fact of a sent application after its details are removed.
  const r = await db.all<{ id: string; job_id: string }>(sql`delete from applications where user_id = ${userId} and id = any(${array(ids, "uuid")}) returning id, job_id`);
  await db.all(sql`delete from saved_jobs where user_id = ${userId} and job_id = any(${array(r.map((x) => x.job_id), "uuid")})`);
  await audit("user", "application.deleted", { userId, detail: { ids: r.map((x) => x.id) } });
  return r.length;
}
export { describe as describeViolation };
