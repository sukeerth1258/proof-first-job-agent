import "server-only";
import { randomUUID } from "node:crypto";
import { db, type Tx } from "./db";
import { AppError, ProviderError } from "./errors";
import { audit, logError } from "./ops";
import { json, sql } from "./sql";

export interface Payloads {
  sync_board: { boardId: string };
  sync_all_boards: Record<string, never>;
  recheck_jobs: Record<string, never>;
  verify_job: { jobId: string };
  dedupe_jobs: Record<string, never>;
  research_company: { companyId: string };
  extract_document: { documentId: string };
  prepare_application: { applicationId: string };
  submit_via_api: { submissionId: string };
  send_email: { draftId: string; approvalId: string };
  check_evidence: { evidenceId: string };
  follow_up_reminders: Record<string, never>;
  provider_health: Record<string, never>;
  reconcile: Record<string, never>;
}
export type JobType = keyof Payloads;
interface QueuedJob { id: string; type: JobType; payload: never; user_id: string | null; attempts: number; max_attempts: number }
type Handler<K extends JobType> = (payload: Payloads[K], ctx: { userId: string | null; attempt: number; lastAttempt: boolean }) => Promise<void>;

const handlers: { [K in JobType]?: Handler<K> } = {};
export function handle<K extends JobType>(type: K, h: Handler<K>) {
  (handlers as Record<string, unknown>)[type] = h;
}

/** Adding the same key while one is waiting or running does nothing. */
export async function enqueue<K extends JobType>(
  type: K, payload: Payloads[K],
  o: { userId?: string; key?: string; delaySeconds?: number; priority?: number; maxAttempts?: number } = {}, t: Tx = db,
) {
  await t.all(sql`insert into background_jobs (type, payload, user_id, idempotency_key, run_at, priority, max_attempts)
    values (${type}, ${json(payload)}, ${o.userId ?? null}, ${o.key ?? null}, now() + make_interval(secs => ${o.delaySeconds ?? 0}::int), ${o.priority ?? 100}, ${o.maxAttempts ?? 4})
    on conflict (idempotency_key) where idempotency_key is not null and status in ('queued','running') do nothing`);
}

const LEASE = 300;
const permanent = (e: unknown) => (e instanceof ProviderError && !e.retryable) || (e instanceof AppError && e.status < 500 && e.status !== 429);

async function run(job: QueuedJob) {
  const h = handlers[job.type] as Handler<JobType> | undefined;
  const lastAttempt = job.attempts >= job.max_attempts;
  try {
    if (!h) throw new AppError(400, "unknown_job", `No handler for ${job.type}`);
    await h(job.payload, { userId: job.user_id, attempt: job.attempts, lastAttempt });
    await db.all(sql`update background_jobs set status = 'done', finished_at = now(), locked_until = null, last_error = null where id = ${job.id}`);
  } catch (e) {
    const message = (e instanceof Error ? e.message : String(e)).slice(0, 1000);
    if (lastAttempt || permanent(e)) {
      await db.all(sql`update background_jobs set status = 'dead', finished_at = now(), locked_until = null, last_error = ${message} where id = ${job.id}`);
      await audit("system", "job.dead", { userId: job.user_id, subject: ["background_job", job.id], detail: { type: job.type, error: message } });
      if (!permanent(e)) await logError(`job:${job.type}`, e, { userId: job.user_id ?? undefined });
    } else {
      // 30s, 2m, 8m… with jitter so retries don't arrive together.
      const wait = Math.round(30 * 4 ** (job.attempts - 1) * (0.8 + Math.random() * 0.4));
      await db.all(sql`update background_jobs set status = 'queued', run_at = now() + make_interval(secs => ${wait}::int), locked_until = null, last_error = ${message} where id = ${job.id}`);
    }
  }
}

/** Works through ready jobs until there are none, or time runs out. Returns how many ran. */
export async function drain(o: { budgetMs: number; concurrency?: number; worker?: string }): Promise<number> {
  await import("./handlers");
  const worker = o.worker ?? `w-${randomUUID().slice(0, 8)}`;
  const deadline = Date.now() + o.budgetMs;
  let ran = 0;
  // Jobs whose worker vanished on the final attempt.
  await db.all(sql`update background_jobs set status = 'dead', finished_at = now(), last_error = coalesce(last_error, 'The worker stopped before finishing')
    where status = 'running' and locked_until < now() and attempts >= max_attempts`);
  while (Date.now() < deadline) {
    const batch = await db.all<QueuedJob>(sql`select id, type, payload, user_id, attempts, max_attempts from claim_background_jobs(${worker}, ${o.concurrency ?? 3}, ${LEASE})`);
    if (!batch.length) break;
    await Promise.all(batch.map(run));
    ran += batch.length;
  }
  return ran;
}
