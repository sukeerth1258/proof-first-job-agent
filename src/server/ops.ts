import "server-only";
import { db, type Tx } from "./db";
import { AppError } from "./errors";
import { json, sql } from "./sql";

export type Bucket = "application_packs" | "emails" | "contact_lookups" | "ai_documents";
const BUCKET_LABEL: Record<Bucket, string> = {
  application_packs: "application packs",
  emails: "emails",
  contact_lookups: "contact lookups",
  ai_documents: "AI documents",
};

export async function audit(
  actor: "user" | "admin" | "system" | "extension",
  action: string,
  o: { userId?: string | null; subject?: [type: string, id: string]; detail?: Record<string, unknown> } = {},
  t: Tx = db,
) {
  await t.all(sql`insert into audit_log (user_id, actor, action, subject_type, subject_id, detail)
    values (${o.userId ?? null}, ${actor}, ${action}, ${o.subject?.[0] ?? null}, ${o.subject?.[1] ?? null}, ${json(o.detail ?? {})})`);
}

export async function notify(
  userId: string,
  n: { kind: string; title: string; body?: string; href?: string; dedupeKey?: string },
  t: Tx = db,
) {
  await t.all(sql`insert into notifications (user_id, kind, title, body, href, dedupe_key)
    values (${userId}, ${n.kind}, ${n.title}, ${n.body ?? ""}, ${n.href ?? null}, ${n.dedupeKey ?? null})
    on conflict (user_id, dedupe_key) do nothing`);
}

/** Charge once per key. Calling again with the same key is free. */
export async function charge(
  userId: string, bucket: Bucket, key: string, reason: string,
  ref?: [type: string, id: string], t: Tx = db,
) {
  const r = await t.one<{ r: string }>(
    sql`select use_credit(${userId}::uuid, ${bucket}, 1, ${key}, ${reason}, ${ref?.[0] ?? null}, ${ref?.[1] ?? null}::uuid) as r`);
  if (r?.r === "insufficient")
    throw new AppError(402, "out_of_credits", `You've used all your ${BUCKET_LABEL[bucket]} for this period. Upgrade your plan or wait for the next one.`, { bucket });
}
export async function refund(userId: string, key: string, reason: string, t: Tx = db): Promise<boolean> {
  return (await t.one<{ r: boolean }>(sql`select refund_credit(${userId}::uuid, ${key}, ${reason}) as r`))?.r ?? false;
}

export async function config<T>(key: string, fallback: T, t: Tx = db): Promise<T> {
  const r = await t.one<{ value: T }>(sql`select value from app_config where key = ${key}`);
  return r ? r.value : fallback;
}

/** Outward actions and paid lookups stop here when a person, or an admin, has hit the stop switch. */
export async function assertNotStopped(userId: string, t: Tx = db) {
  if (await config("emergency_stop", false, t))
    throw new AppError(423, "platform_stopped", "Submissions, emails and lookups are paused for everyone right now.");
  const u = await t.one<{ emergency_stop: boolean; status: string }>(sql`select emergency_stop, status from users where id = ${userId}`);
  if (!u || u.status !== "active") throw new AppError(403, "account_suspended", "This account is suspended.");
  if (u.emergency_stop)
    throw new AppError(423, "emergency_stop", "Your emergency stop is on. Turn it off in Settings to continue.");
}

export async function rateLimited(key: string, windowSeconds: number, max: number): Promise<boolean> {
  return (await db.one<{ hit: boolean }>(sql`select hit_rate_limit(${key}, ${windowSeconds}, ${max}) as hit`))?.hit ?? false;
}

export async function logError(scope: string, e: unknown, o: { requestId?: string; userId?: string } = {}) {
  const err = e instanceof Error ? e : new Error(String(e));
  console.error(`[${scope}]`, err);
  await db.all(sql`insert into error_log (request_id, scope, message, stack, user_id)
    values (${o.requestId ?? null}, ${scope}, ${err.message.slice(0, 2000)}, ${err.stack?.slice(0, 8000) ?? null}, ${o.userId ?? null})`)
    .catch((x) => console.error("[error_log]", x));
}

/**
 * Runs one paid provider call. The cost is reserved against the user's budget
 * first, so parallel calls can't overspend, and released if the call fails
 * before the provider would have billed it.
 */
export async function metered<T>(
  o: { userId: string | null; provider: string; operation: string; costMicros?: number },
  call: () => Promise<{ value: T; costMicros?: number; units?: Record<string, unknown> }>,
): Promise<T> {
  const p = await db.one<{ enabled: boolean; cost: number; name: string }>(
    sql`select enabled, cost_micros_per_call::float8 as cost, name from provider_configs where id = ${o.provider}`);
  if (p && !p.enabled) throw new AppError(503, "provider_disabled", `${p.name} is switched off by an administrator.`);
  const estimate = Math.round(o.costMicros ?? p?.cost ?? 0);
  const id = (await db.one<{ id: string | null }>(
    sql`select reserve_spend(${o.userId}::uuid, ${o.provider}, ${o.operation}, ${estimate}::bigint) as id`))?.id;
  if (!id) throw new AppError(402, "budget_reached", "This would go over your monthly budget. Raise the limit on the Budget page to continue.");
  const started = Date.now();
  try {
    const r = await call();
    await db.all(sql`update provider_usage set status = 'ok', cost_micros = ${Math.round(r.costMicros ?? estimate)}::bigint,
      units = ${json(r.units ?? {})}, latency_ms = ${Date.now() - started} where id = ${id}`);
    await db.all(sql`update provider_configs set last_ok_at = now() where id = ${o.provider}`);
    return r.value;
  } catch (e) {
    const message = (e instanceof Error ? e.message : String(e)).slice(0, 500);
    await db.all(sql`update provider_usage set status = 'failed', cost_micros = 0, error = ${message}, latency_ms = ${Date.now() - started} where id = ${id}`);
    await db.all(sql`update provider_configs set last_error = ${message}, last_error_at = now() where id = ${o.provider}`);
    throw e;
  }
}

/** Charge, do the work, and give the credit back if the work fails. */
export async function withCredit<T>(
  userId: string, bucket: Bucket, key: string, reason: string, ref: [string, string] | undefined, work: () => Promise<T>,
): Promise<T> {
  await charge(userId, bucket, key, reason, ref);
  try {
    return await work();
  } catch (e) {
    await refund(userId, key, "The work didn't finish");
    throw e;
  }
}
