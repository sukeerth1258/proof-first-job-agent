import "server-only";
import { db, transaction } from "./db";
import { isConfigured } from "./env";
import { audit, notify, refund } from "./ops";
import { enqueue, handle } from "./queue";
import { sql } from "./sql";
import { moveSubmission, prepareApplication } from "./services/applications";
import { researchCompany } from "./services/companies";
import { extractDocument } from "./services/documents";
import { remindFollowUps, sendApproved } from "./services/email";
import { dedupe, expireOldJobs, jobsDueRecheck, recheckJob, syncBoard } from "./services/jobs";
import { checkEvidence } from "./services/proof";
import { submitViaApi } from "./services/submission";
import { env } from "./env";

handle("sync_board", async (p) => void (await syncBoard(p.boardId)));
handle("sync_all_boards", async () => {
  for (const b of await db.all<{ id: string }>(sql`select b.id from source_boards b join sources s on s.id = b.source_id where b.enabled and s.enabled and (b.last_synced_at is null or b.last_synced_at < now() - interval '6 hours')`)) await enqueue("sync_board", { boardId: b.id }, { key: `board:${b.id}`, priority: 200 });
});
handle("recheck_jobs", async () => {
  await expireOldJobs();
  for (const j of await jobsDueRecheck()) await enqueue("verify_job", { jobId: j.id }, { key: `verify:${j.id}`, priority: 150 });
});
handle("verify_job", async (p) => void (await recheckJob(p.jobId)));
handle("dedupe_jobs", () => transaction((t) => dedupe(t)));
handle("research_company", (p, c) => researchCompany(p.companyId, c.userId, c.lastAttempt));
handle("extract_document", (p, c) => extractDocument(p.documentId, c.lastAttempt));
handle("prepare_application", (p, c) => prepareApplication(p.applicationId, c.lastAttempt));
handle("submit_via_api", (p) => submitViaApi(p.submissionId));
handle("send_email", (p, c) => sendApproved(p.draftId, p.approvalId, c.lastAttempt));
handle("check_evidence", (p) => checkEvidence(p.evidenceId));
handle("follow_up_reminders", () => remindFollowUps());

/** Free or unmetered endpoints only, so a health check never spends anyone's quota. */
const HEALTH: Partial<Record<string, () => Promise<Response>>> = {
  hunter: () => fetch("https://api.hunter.io/v2/account", { headers: { "x-api-key": env().HUNTER_API_KEY! }, signal: AbortSignal.timeout(10_000) }),
  anthropic: () => fetch("https://api.anthropic.com/v1/models?limit=1", { headers: { "x-api-key": env().ANTHROPIC_API_KEY!, "anthropic-version": "2023-06-01" }, signal: AbortSignal.timeout(10_000) }),
  razorpay: () => fetch("https://api.razorpay.com/v1/plans?count=1", { headers: { authorization: `Basic ${Buffer.from(`${env().RAZORPAY_KEY_ID}:${env().RAZORPAY_KEY_SECRET}`).toString("base64")}` }, signal: AbortSignal.timeout(10_000) }),
};
handle("provider_health", async () => {
  await Promise.all((["hunter", "anthropic", "razorpay"] as const).filter((id) => isConfigured(id)).map(async (id) => {
    const error = await HEALTH[id]!().then((r) => (r.ok ? null : `Health check answered ${r.status}`), () => "Health check got no answer");
    await db.all(error ? sql`update provider_configs set last_error = ${error}, last_error_at = now() where id = ${id}` : sql`update provider_configs set last_ok_at = now() where id = ${id}`);
  }));
});

/** Settles whatever a crash or a lost worker left half-done, and clears old housekeeping rows. */
handle("reconcile", async () => {
  const lost = await db.all<{ user_id: string; draft_id: string; to_email: string }>(sql`update sent_emails set status = 'unknown', error = 'We lost contact while sending' where status = 'sending' and created_at < now() - interval '15 minutes' returning user_id, draft_id, to_email`);
  for (const s of lost) {
    await db.all(sql`update email_drafts set status = 'unknown', error = 'We lost contact while sending' where id = ${s.draft_id}`);
    await notify(s.user_id, { kind: "email", title: "Check whether an email went out", body: `We lost contact while sending to ${s.to_email}. Look in your Sent folder, then tell us.`, href: `/email/${s.draft_id}`, dedupeKey: `lost:${s.draft_id}` });
  }
  const stuck = await db.all<{ id: string; user_id: string }>(sql`select a.id, a.user_id from applications a where a.status = 'preparing' and a.updated_at < now() - interval '30 minutes' and not exists (select 1 from background_jobs b where b.type = 'prepare_application' and b.payload->>'applicationId' = a.id::text and b.status in ('queued','running'))`);
  for (const a of stuck) {
    await refund(a.user_id, `pack:${a.id}`, "Preparation didn't finish");
    await db.all(sql`update applications set status = 'saved', prepare_error = 'Preparation didn''t finish. Your credit was returned.' where id = ${a.id} and status = 'preparing'`);
  }
  const idle = await db.all<{ id: string; user_id: string }>(sql`select id, user_id from application_submissions where method = 'employer_api' and status = 'prepared' and created_at < now() - interval '30 minutes'`);
  for (const s of idle) await moveSubmission(s.user_id, s.id, "failed", { error: "It wasn't sent in time." });
  await db.all(sql`update documents set extraction_status = 'failed', extraction_error = 'We couldn''t finish reading this file. Try uploading it again.' where extraction_status in ('queued','running') and created_at < now() - interval '1 hour'`);
  await db.all(sql`update companies set research_status = 'failed', research_error = 'The research didn''t finish. Try again.' where research_status in ('queued','running') and updated_at < now() - interval '1 hour'`);
  await db.all(sql`update provider_usage set status = 'failed', cost_micros = 0, error = 'No result recorded' where status = 'reserved' and created_at < now() - interval '1 hour'`);
  await db.all(sql`delete from rate_limits where window_start < now() - interval '2 days'`);
  const { n } = (await db.one<{ n: number }>(sql`with d as (delete from background_jobs where status = 'done' and finished_at < now() - interval '7 days' returning 1) select count(*)::int as n from d`))!;
  if (lost.length + stuck.length + idle.length) await audit("system", "reconcile", { detail: { emails: lost.length, applications: stuck.length, submissions: idle.length, cleared: n } });
});

/** Everything that recurs. Keys are per period, so calling this often is harmless. */
export async function scheduleRecurring(now = new Date()) {
  const hour = now.toISOString().slice(0, 13), day = hour.slice(0, 10);
  const once = async (type: Parameters<typeof enqueue>[0], period: string) => {
    if (await db.one(sql`select 1 from background_jobs where type = ${type} and idempotency_key = ${`${type}:${period}`}`)) return;
    await enqueue(type, {} as never, { key: `${type}:${period}`, priority: 180 });
  };
  await Promise.all([once("sync_all_boards", hour), once("recheck_jobs", hour), once("follow_up_reminders", hour), once("reconcile", hour), once("provider_health", hour), once("dedupe_jobs", day)]);
}
