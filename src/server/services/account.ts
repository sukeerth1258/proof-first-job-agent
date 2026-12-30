import "server-only";
import { supabaseAdmin } from "../storage";
import { asUser, db } from "../db";
import { isConfigured } from "../env";
import { conflict } from "../errors";
import { audit } from "../ops";
import { array, ident, sql } from "../sql";
import { disconnectGmail } from "./email";
import { countStatuses, listApplications } from "./applications";
import { balances } from "./billing";

export interface Notice { id: string; kind: string; title: string; body: string; href: string | null; read_at: string | null; created_at: string }
export const notices = (userId: string) => asUser(userId, (t) => t.all<Notice>(sql`select id, kind, title, body, href, read_at, created_at from notifications order by created_at desc limit 30`));
export const readNotices = (userId: string, ids?: string[]) => asUser(userId, (t) => t.all(sql`update notifications set read_at = now() where read_at is null ${ids ? sql`and id = any(${array(ids, "uuid")})` : sql``}`));
export async function setEmergencyStop(userId: string, on: boolean) {
  await db.all(sql`update users set emergency_stop = ${on} where id = ${userId}`);
  // Stopping also withdraws approvals still inside their undo window.
  if (on) {
    await db.all(sql`with a as (update approvals set revoked_at = now() where user_id = ${userId} and subject_type = 'email' and revoked_at is null and exists (select 1 from email_drafts d where d.id = subject_id and d.status = 'approved') returning subject_id)
      update email_drafts set status = 'draft' where id in (select subject_id from a)`);
  }
  await audit("user", on ? "emergency_stop.on" : "emergency_stop.off", { userId });
}
export const stopState = (userId: string) => db.one<{ mine: boolean; everyone: boolean }>(sql`select emergency_stop as mine, coalesce((select value = 'true'::jsonb from app_config where key = 'emergency_stop'), false) as everyone from users where id = ${userId}`).then((r) => r!);
export async function exportAccount(userId: string) {
  const tables = ["profiles", "preferences", "claims", "evidence", "documents", "saved_jobs", "contacts", "contact_emails", "resumes", "cover_letters", "portfolios", "applications", "application_answers", "application_events", "approvals", "application_submissions", "email_drafts", "sent_emails", "follow_ups", "interviews", "interview_answers", "subscriptions", "payments", "credit_log"];
  const out: Record<string, unknown> = { exported_at: new Date().toISOString() };
  await asUser(userId, async (t) => { for (const n of tables) out[n] = (await t.all<{ row: unknown }>(sql`select to_jsonb(x) - 'extracted_text' - 'github_challenge' as row from ${ident(n)} x`)).map((r) => r.row); });
  await audit("user", "account.exported", { userId });
  return out;
}
export async function deleteAccount(userId: string) {
  if (await db.one(sql`select 1 from subscriptions where user_id = ${userId} and status in ('active','authenticated','pending') and not cancel_at_period_end`)) throw conflict("active_plan", "Cancel your plan first, so you aren't charged again.");
  if (await db.one(sql`select 1 from oauth_connections where user_id = ${userId}`)) await disconnectGmail(userId).catch(() => {});
  const files = await db.all<{ storage_path: string }>(sql`select storage_path from documents where user_id = ${userId}`);
  if (files.length) { const { error } = await supabaseAdmin().storage.from("documents").remove(files.map((f) => f.storage_path)); if (error) throw new Error(`Storage delete failed: ${error.message}`); }
  await audit("user", "account.deleted", { userId });
  const { error } = await supabaseAdmin().auth.admin.deleteUser(userId);
  if (error) throw new Error(`Account delete failed: ${error.message}`);
}

/** What the frame around every page needs. */
export async function frame(userId: string) {
  const [list, stop, me] = await Promise.all([notices(userId), stopState(userId), asUser(userId, (t) => t.one<{ name: string; waiting: number }>(sql`select (select full_name from profiles) as name, (select count(*)::int from applications where status = 'ready_for_review') + (select count(*)::int from email_drafts where status in ('draft','failed') and btrim(subject) <> '' and btrim(body) <> '') as waiting`))]);
  return { notices: list, stop, name: me?.name ?? "", waiting: me?.waiting ?? 0 };
}
export async function dashboard(userId: string) {
  const [apps, by, counts, credits, stop] = await Promise.all([
    listApplications(userId), countStatuses(userId),
    asUser(userId, (t) => t.one<{ claims_pending: number; claims_ready: number; drafts: number; followups: number; sent: number; replied: number; contacts: number; resumes: number; name: string; onboarded: boolean; next_interview: { id: string; title: string; company: string; at: string } | null }>(sql`select
      (select count(*)::int from claims where status in ('unverified','needs_evidence')) as claims_pending, (select count(*)::int from claims where status in ('verified','user_confirmed')) as claims_ready, (select count(*)::int from email_drafts where status in ('draft','failed','unknown')) as drafts,
      (select count(*)::int from follow_ups where status in ('due','scheduled') and due_at <= now()) as followups, (select count(*)::int from sent_emails where status = 'sent') as sent, (select count(*)::int from sent_emails where replied_at is not null) as replied, (select count(*)::int from contacts) as contacts, (select count(*)::int from resumes) as resumes,
      (select full_name from profiles) as name, (select onboarding_completed_at is not null from profiles) as onboarded,
      (select jsonb_build_object('id', i.id, 'title', j.title, 'company', j.company_name, 'at', i.scheduled_at) from interviews i join applications a on a.id = i.application_id join jobs j on j.id = a.job_id where i.status = 'scheduled' and i.scheduled_at > now() order by i.scheduled_at limit 1) as next_interview`)),
    balances(userId), stopState(userId),
  ]);
  return { apps, ...counts!, credits, stop, claude: isConfigured("anthropic"), by };
}
