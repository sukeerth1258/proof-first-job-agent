import "server-only";
import { slotFor } from "@/lib/form-map";
import { domainOf } from "@/lib/text";
import { randomToken, decrypt, encrypt, sha256 } from "../crypto";
import { asUser, db } from "../db";
import { AppError, badRequest, notFound } from "../errors";
import { assertNotStopped, audit } from "../ops";
import { submitGreenhouse, submitLever } from "../providers/submit";
import { renderLetter, renderResume } from "../render/files";
import { sql } from "../sql";
import type { Template } from "@/lib/documents";
import { moveSubmission, type Snapshot, type SubmissionStatus } from "./applications";

/** Files come from the approved snapshot, never from the current draft. */
export async function snapshotFile(s: Snapshot, kind: "resume" | "cover_letter", format: "pdf" | "docx" = "pdf") {
  if (kind === "resume") { if (!s.resume) throw notFound("The resume"); return renderResume(s.resume.content, s.resume.template as Template, format); }
  if (!s.letter) throw notFound("The cover letter");
  return renderLetter(s.applicant.name, [s.applicant.email, s.applicant.phone].filter(Boolean).join("  |  "), s.letter.paragraphs, format);
}

/* --------------------------------------------------- employer's own API */

const credentialContext = (source: string, board: string) => `employer:${source}:${board}`;
export async function submitViaApi(submissionId: string) {
  const s = await db.one<{ user_id: string; status: SubmissionStatus; snapshot: Snapshot; external_id: string; source_id: string; board_token: string; api_key_enc: string | null }>(sql`select s.user_id, s.status, s.snapshot, j.external_id, j.source_id, j.board_token, c.api_key_enc from application_submissions s join applications a on a.id = s.application_id join jobs j on j.id = a.job_id
    join approvals p on p.id = s.approval_id and p.revoked_at is null left join employer_api_credentials c on c.source_id = j.source_id and c.board_token = j.board_token and c.enabled where s.id = ${submissionId} and s.method = 'employer_api'`);
  if (!s || s.status !== "prepared") return;
  const o = { actor: "system" as const };
  try {
    await assertNotStopped(s.user_id);
    if (!s.api_key_enc) throw badRequest("The employer has withdrawn direct access.");
    const key = decrypt(s.api_key_enc, credentialContext(s.source_id, s.board_token)), id = s.external_id.split(":")[1]!;
    const resume = await snapshotFile(s.snapshot, "resume"), letter = s.snapshot.letter ? await snapshotFile(s.snapshot, "cover_letter") : null;
    // Recorded before the call: if we stop halfway, it shows as unconfirmed, not unsent.
    await moveSubmission(s.user_id, submissionId, "submit_pressed", o);
    const r = s.source_id === "greenhouse" ? await submitGreenhouse(key, s.snapshot, id, resume, letter) : await submitLever(key, s.snapshot, id, resume, letter, s.snapshot.letter?.paragraphs.map((p) => p.text).join("\n\n") ?? null);
    if (r.status === "confirmed") await moveSubmission(s.user_id, submissionId, "confirmed", { ...o, source: "employer_api", detail: r.detail, externalId: r.externalId });
    else if (r.status === "failed") await moveSubmission(s.user_id, submissionId, "failed", { ...o, error: r.detail });
    else await db.all(sql`update application_submissions set error = ${r.detail} where id = ${submissionId}`);
  } catch (e) {
    if (!(e instanceof AppError)) throw e;
    await moveSubmission(s.user_id, submissionId, "failed", { ...o, error: e.message });
  }
}
export async function setEmployerKey(adminId: string, v: { sourceId: "greenhouse" | "lever"; board: string; key: string; authorisedBy: string }) {
  await db.all(sql`insert into employer_api_credentials (source_id, board_token, api_key_enc, authorised_by) values (${v.sourceId}, ${v.board}, ${encrypt(v.key, credentialContext(v.sourceId, v.board))}, ${v.authorisedBy}) on conflict (source_id, board_token) do update set api_key_enc = excluded.api_key_enc, authorised_by = excluded.authorised_by, enabled = true`);
  await audit("admin", "employer_key.set", { userId: adminId, detail: { source: v.sourceId, board: v.board, authorisedBy: v.authorisedBy } });
}

/* ----------------------------------------------------- Chrome extension */

export async function createExtensionToken(userId: string): Promise<{ token: string; expiresAt: string }> {
  const token = `pfx_${randomToken(32)}`;
  await db.all(sql`update extension_tokens set revoked_at = now() where user_id = ${userId} and revoked_at is null`);
  const r = await db.one<{ expires_at: string }>(sql`insert into extension_tokens (user_id, token_hash, expires_at) values (${userId}, ${sha256(token)}, now() + interval '90 days') returning expires_at`);
  await audit("user", "extension.paired", { userId });
  return { token, expiresAt: r!.expires_at };
}
export const extensionStatus = (userId: string) => asUser(userId, (t) => t.one<{ created_at: string; last_used_at: string | null; expires_at: string }>(sql`select created_at, last_used_at, expires_at from extension_tokens where revoked_at is null and expires_at > now() order by created_at desc limit 1`)).then((r) => r ?? null);
export async function revokeExtension(userId: string) {
  await db.all(sql`update extension_tokens set revoked_at = now() where user_id = ${userId} and revoked_at is null`);
  await audit("user", "extension.unpaired", { userId });
}
export async function extensionUser(header: string | null): Promise<string> {
  const token = header?.match(/^Bearer (pfx_[\w-]{40,60})$/)?.[1];
  const r = token && (await db.one<{ user_id: string }>(sql`update extension_tokens x set last_used_at = now() from users u where u.id = x.user_id and u.status = 'active' and x.token_hash = ${sha256(token)} and x.revoked_at is null and x.expires_at > now() returning x.user_id`));
  if (!r) throw new AppError(401, "not_paired", "This extension isn't connected. Get a new code in Settings.");
  return r.user_id;
}
const OPEN = ["prepared", "form_opened", "form_filled", "submit_pressed"];
interface OpenSubmission { id: string; status: SubmissionStatus; application_url: string; snapshot: Snapshot; external_id: string }
const open = (userId: string) => asUser(userId, (t) => t.all<OpenSubmission>(sql`select s.id, s.status, s.application_url, s.snapshot, j.external_id from application_submissions s join applications a on a.id = s.application_id join jobs j on j.id = a.job_id
  where s.method = 'extension' and s.status in ('prepared','form_opened','form_filled','submit_pressed') order by s.created_at desc limit 20`));

/** A page matches only on the employer's own vacancy ID, so an approval can't be spent on a different job. */
export function pageMatches(pageUrl: string, s: Pick<OpenSubmission, "application_url" | "external_id">): boolean {
  let page: URL;
  try { page = new URL(pageUrl); } catch { return false; }
  const id = s.external_id.split(":")[1]!, site = (h: string | null) => h?.split(".").slice(-2).join(".");
  return page.protocol === "https:" && site(page.hostname) === site(domainOf(s.application_url)) && (page.pathname.split("/").includes(id) || page.searchParams.get("token") === id || page.searchParams.get("gh_jid") === id);
}
export async function extensionLookup(userId: string, pageUrl: string) {
  const list = await open(userId);
  const brief = (s: OpenSubmission) => ({ id: s.id, status: s.status, title: s.snapshot.job.title, company: s.snapshot.job.company, url: s.application_url });
  const hit = list.find((s) => pageMatches(pageUrl, s));
  return {
    waiting: list.map(brief),
    match: hit ? { ...brief(hit), applicant: hit.snapshot.applicant, hasLetter: !!hit.snapshot.letter, letterText: hit.snapshot.letter?.paragraphs.map((p) => p.text).join("\n\n") ?? null,
      answers: hit.snapshot.answers.map((a) => ({ ...a, slot: slotFor({ name: a.name, label: a.label, type: a.type as never }) })) } : null,
  };
}
export async function extensionFile(userId: string, submissionId: string, kind: "resume" | "cover_letter") {
  const s = (await open(userId)).find((x) => x.id === submissionId);
  if (!s) throw notFound("That application");
  return snapshotFile(s.snapshot, kind);
}
export async function extensionEvent(userId: string, submissionId: string, e: { type: "form_opened" | "form_filled" | "submit_pressed" | "confirmed" | "failed"; url: string; detail?: string; filled?: unknown }) {
  const s = await asUser(userId, (t) => t.one<OpenSubmission & { approval_ok: boolean }>(sql`select s.id, s.status, s.application_url, s.snapshot, j.external_id, exists (select 1 from approvals p where p.id = s.approval_id and p.revoked_at is null) as approval_ok from application_submissions s join applications a on a.id = s.application_id join jobs j on j.id = a.job_id where s.id = ${submissionId} and s.method = 'extension'`));
  if (!s) throw notFound("That application");
  if (e.type === "submit_pressed") {
    await assertNotStopped(userId);
    if (!s.approval_ok) throw new AppError(409, "not_approved", "This application is no longer approved. Review it again first.");
    if (!OPEN.includes(s.status)) throw new AppError(409, "closed", "This application attempt is already closed.");
    if (!pageMatches(e.url, s)) throw badRequest("This page isn't the vacancy you approved.");
  }
  // Confirmation pages don't always keep the vacancy ID, but the button must have been pressed first.
  if (e.type === "confirmed" && s.status !== "submit_pressed" && s.status !== "confirmed") throw badRequest("Nothing was submitted, so there's nothing to confirm.");
  await moveSubmission(userId, submissionId, e.type, { actor: "extension", source: e.type === "confirmed" ? "page_detected" : undefined, detail: e.detail, error: e.type === "failed" ? e.detail ?? "The form wasn't sent." : undefined, filled: e.filled });
}
