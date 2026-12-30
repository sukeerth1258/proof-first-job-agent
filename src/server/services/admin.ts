import "server-only";
import { asUser, db, transaction } from "../db";
import { env, missingCredentials, type ProviderId } from "../env";
import { badRequest, notFound } from "../errors";
import { audit } from "../ops";
import { ashby, greenhouse, lever } from "../providers/jobs/boards";
import { enqueue, type JobType } from "../queue";
import { json, sql } from "../sql";

export async function overview() {
  const [totals, statuses, queue, providers, days] = await Promise.all([
    db.one<{ users: number; active7: number; paying: number; jobs: number; companies: number; submitted: number; emails: number; errors24: number; revenue: number; spend: number }>(sql`select (select count(*)::int from users) as users, (select count(distinct user_id)::int from audit_log where actor = 'user' and created_at > now() - interval '7 days') as active7,
      (select count(distinct user_id)::int from subscriptions where status = 'active') as paying, (select count(*)::int from jobs where closed_at is null and duplicate_of is null) as jobs, (select count(*)::int from companies) as companies, (select count(*)::int from application_submissions where status = 'confirmed') as submitted,
      (select count(*)::int from sent_emails where status = 'sent') as emails, (select count(*)::int from error_log where created_at > now() - interval '24 hours') as errors24, (select coalesce(sum(amount_minor),0)::bigint from payments where status = 'captured' and created_at >= date_trunc('month', now(), 'UTC')) as revenue,
      (select coalesce(sum(cost_micros),0)::bigint from provider_usage where created_at >= date_trunc('month', now(), 'UTC')) as spend`),
    db.all<{ status: string; n: number }>(sql`select status, count(*)::int as n from applications group by 1 order by 2 desc`),
    db.all<{ status: string; n: number; oldest: string | null }>(sql`select status, count(*)::int as n, min(run_at) filter (where status = 'queued' and run_at <= now()) as oldest from background_jobs group by 1`),
    db.all<{ id: string; name: string; category: string; enabled: boolean; cost_micros_per_call: number; last_ok_at: string | null; last_error: string | null; last_error_at: string | null; calls: number; failed: number; cost: number; latency: number | null }>(sql`select p.id, p.name, p.category, p.enabled, p.cost_micros_per_call, p.last_ok_at, p.last_error, p.last_error_at, count(u.id)::int as calls, count(u.id) filter (where u.status = 'failed')::int as failed, coalesce(sum(u.cost_micros),0)::bigint as cost, avg(u.latency_ms)::int as latency
      from provider_configs p left join provider_usage u on u.provider = p.id and u.created_at > now() - interval '30 days' group by p.id order by p.category, p.name`),
    db.all<{ day: string; signups: number; applications: number }>(sql`select d::date as day, (select count(*)::int from users where created_at::date = d::date) as signups, (select count(*)::int from application_submissions where confirmed_at::date = d::date) as applications from generate_series(now() - interval '13 days', now(), interval '1 day') d order by 1`),
  ]);
  return { totals: totals!, statuses, queue, days, providers: providers.map((p) => ({ ...p, missing: missingCredentials(p.id as ProviderId) })), model: env().ANTHROPIC_MODEL };
}
export const users = (q?: string) => db.all<{ id: string; email: string; role: string; status: string; created_at: string; full_name: string; plan: string; applications: number; sent: number; spend: number }>(sql`select u.id, u.email, u.role, u.status, u.created_at, p.full_name, (select plan_id from current_plan(u.id)) as plan, (select count(*)::int from application_submissions s where s.user_id = u.id and s.status = 'confirmed') as applications,
  (select count(*)::int from sent_emails s where s.user_id = u.id and s.status = 'sent') as sent, (select coalesce(sum(cost_micros),0)::bigint from provider_usage x where x.user_id = u.id and x.created_at >= date_trunc('month', now(), 'UTC')) as spend
  from users u join profiles p on p.user_id = u.id where ${q ? sql`(u.email ilike ${`%${q.replace(/[\\%_]/g, "\\$&")}%`} or p.full_name ilike ${`%${q.replace(/[\\%_]/g, "\\$&")}%`})` : sql`true`} order by u.created_at desc limit 100`);
export async function setUserStatus(adminId: string, userId: string, status: "active" | "suspended") {
  if (adminId === userId) throw badRequest("You can't suspend yourself.");
  if (!(await db.one(sql`update users set status = ${status} where id = ${userId} returning id`))) throw notFound("That user");
  await audit("admin", `user.${status}`, { userId: adminId, subject: ["user", userId] });
}
export async function grantCredits(adminId: string, userId: string, bucket: string, amount: number, reason: string, key: string) {
  await db.all(sql`insert into credit_log (user_id, bucket, delta, kind, reason, idempotency_key) values (${userId}, ${bucket}, ${amount}, 'grant', ${reason}, ${`grant:${key}`}) on conflict (user_id, idempotency_key) do nothing`);
  await audit("admin", "credits.granted", { userId: adminId, subject: ["user", userId], detail: { bucket, amount, reason } });
}
export const subscriptions = () => db.all<{ id: string; email: string; plan_id: string; status: string; current_end: string | null; cancel_at_period_end: boolean; created_at: string }>(sql`select s.id, u.email, s.plan_id, s.status, s.current_end, s.cancel_at_period_end, s.created_at from subscriptions s join users u on u.id = s.user_id order by s.created_at desc limit 100`);
export const payments = () => db.all<{ id: string; email: string; provider_payment_id: string; amount_minor: number; currency: string; status: string; created_at: string }>(sql`select p.id, u.email, p.provider_payment_id, p.amount_minor, p.currency, p.status, p.created_at from payments p join users u on u.id = p.user_id order by p.created_at desc limit 100`);
export async function logs() {
  const [errors, auditLog, dead] = await Promise.all([
    db.all<{ id: number; request_id: string | null; scope: string; message: string; created_at: string }>(sql`select id, request_id, scope, message, created_at from error_log order by id desc limit 100`),
    db.all<{ id: number; actor: string; action: string; email: string | null; subject_type: string | null; subject_id: string | null; created_at: string }>(sql`select a.id, a.actor, a.action, u.email, a.subject_type, a.subject_id, a.created_at from audit_log a left join users u on u.id = a.user_id order by a.id desc limit 150`),
    db.all<{ id: string; type: JobType; last_error: string | null; attempts: number; finished_at: string | null }>(sql`select id, type, last_error, attempts, finished_at from background_jobs where status = 'dead' order by finished_at desc nulls last limit 50`),
  ]);
  return { errors, audit: auditLog, dead: dead.map((d) => ({ ...d, retryable: RETRYABLE.includes(d.type) })) };
}
const RETRYABLE: JobType[] = ["sync_board", "sync_all_boards", "recheck_jobs", "verify_job", "dedupe_jobs", "research_company", "extract_document", "check_evidence", "follow_up_reminders", "provider_health", "reconcile"];
/** Sending and submitting are never replayed from here: that could contact an employer twice. */
export async function retryDead(adminId: string, id: string) {
  const j = await db.one<{ type: JobType }>(sql`select type from background_jobs where id = ${id} and status = 'dead'`);
  if (!j) throw notFound("That job");
  if (!RETRYABLE.includes(j.type)) throw badRequest("This one reaches people outside the platform, so its owner has to start it again.");
  await db.all(sql`update background_jobs set status = 'queued', attempts = 0, run_at = now(), finished_at = null where id = ${id}`);
  await audit("admin", "job.retried", { userId: adminId, subject: ["background_job", id] });
}
export async function setProvider(adminId: string, id: string, v: { enabled: boolean; costMicros: number }) {
  await db.all(sql`update provider_configs set enabled = ${v.enabled}, cost_micros_per_call = ${v.costMicros}::bigint where id = ${id}`);
  await audit("admin", "provider.saved", { userId: adminId, subject: ["provider", id], detail: v });
}
export async function setSource(adminId: string, id: string, enabled: boolean) {
  await db.all(sql`update sources set enabled = ${enabled} where id = ${id}`);
  await audit("admin", "source.saved", { userId: adminId, subject: ["source", id], detail: { enabled } });
}
export async function addBoard(adminId: string, v: { sourceId: "greenhouse" | "lever" | "ashby"; token: string; company: string; domain: string | null }) {
  // Proves the board exists before it's saved.
  const jobs = await { greenhouse, lever, ashby }[v.sourceId].list(v.token, v.company).catch(() => null);
  if (!jobs) throw badRequest(`${v.sourceId} has no public board called ${v.token}.`);
  const b = await db.one<{ id: string }>(sql`insert into source_boards (source_id, board_token, company_name, company_domain) values (${v.sourceId}, ${v.token}, ${v.company}, ${v.domain}) on conflict (source_id, board_token) do update set enabled = true, company_name = excluded.company_name, company_domain = excluded.company_domain returning id`);
  await enqueue("sync_board", { boardId: b!.id }, { key: `board:${b!.id}` });
  await audit("admin", "board.added", { userId: adminId, detail: v });
  return { found: jobs.length };
}
export async function setBoard(adminId: string, id: string, enabled: boolean) { await db.all(sql`update source_boards set enabled = ${enabled} where id = ${id}`); await audit("admin", "board.saved", { userId: adminId, subject: ["board", id], detail: { enabled } }); }
export const settings = () => db.all<{ key: string; value: number | boolean; description: string }>(sql`select key, value, description from app_config order by key`);
export async function setSetting(adminId: string, key: string, value: number | boolean) {
  await transaction(async (t) => {
    const old = await t.one<{ value: unknown }>(sql`select value from app_config where key = ${key}`);
    if (!old) throw notFound("That setting");
    if (typeof old.value !== typeof value || (typeof value === "number" && (value < 0 || !Number.isInteger(value)))) throw badRequest("That value isn't allowed for this setting.");
    await t.all(sql`update app_config set value = ${json(value)} where key = ${key}`);
    await audit("admin", "setting.saved", { userId: adminId, subject: ["setting", key], detail: { from: old.value, to: value } }, t);
  });
}
export const runs = () => db.all<{ id: string; source: string; status: string; found: number; inserted: number; error: string | null; started_at: string; ms: number | null }>(sql`select r.id, s.name as source, r.status, r.found, r.inserted, r.error, r.started_at, (extract(epoch from r.finished_at - r.started_at) * 1000)::int as ms from source_runs r join sources s on s.id = r.source_id order by r.started_at desc limit 40`);
export { asUser };
export const syncNow = () => enqueue("sync_all_boards", {}, { key: "sync_all_boards:manual" }).then(() => null);
