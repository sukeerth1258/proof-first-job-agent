import "server-only";
import { randomUUID } from "node:crypto";
import { dedupeKey, mentionsSponsorship, type JobDraft, type JobQuestion } from "@/lib/jobs";
import { matchJob, type Match, type MatchJob } from "@/lib/matching";
import { domainOf, htmlToText, normaliseCompany, safeUrl } from "@/lib/text";
import { verifyJob, type JobStatus, type Reason } from "@/lib/verification";
import { asUser, db, transaction, type Tx } from "../db";
import { AppError, notFound } from "../errors";
import { robotsAllows, safeFetch } from "../net/safe-fetch";
import { config, metered, notify, refund } from "../ops";
import { ashby, greenhouse, lever } from "../providers/jobs/boards";
import { adzuna, arbeitnow, jsearch, remotive } from "../providers/jobs/search";
import type { BoardSource, JobQuery, SearchSource } from "../providers/jobs/types";
import { array, empty, join, json, sql } from "../sql";
import { matchProfile } from "./profile";

const BOARDS: Record<string, BoardSource> = { greenhouse, lever, ashby };
const SEARCHES: Record<string, SearchSource> = { remotive, arbeitnow, adzuna, jsearch };
export const SOURCE_IDS = ["greenhouse", "lever", "ashby", "remotive", "arbeitnow", "adzuna", "jsearch"] as const;
export type SourceId = (typeof SOURCE_IDS)[number];

export interface JobRow {
  id: string; source_id: string; source_name: string; board_token: string | null; company_id: string | null; company_name: string; company_domain: string | null; title: string; department: string | null; location: string | null;
  country: string | null; city: string | null; workplace_type: MatchJob["workplace"]; employment_type: MatchJob["employment"]; experience_level: MatchJob["level"]; salary_min: number | null; salary_max: number | null;
  salary_currency: string | null; salary_period: MatchJob["salaryPeriod"]; salary_estimated: boolean; url: string; apply_url: string; posted_at: string | null; expires_at: string | null; last_seen_at: string; closed_at: string | null;
  verification_status: JobStatus; verification_reasons: Reason[]; verified_at: string | null; saved: boolean; application_id: string | null; application_status: string | null; /** Why preparing stopped, or what to know about a finished pack. */ prepare_error: string | null; description: string;
}

/* ------------------------------------------------------------- storing */

const PERIODS = ["year", "month", "week", "day", "hour"];
/** One odd number from a source must not cost us the rest of its jobs. */
const pay = (n: number | null | undefined) => (n && Number.isFinite(n) && n > 0 && n < 1e11 ? Math.round(n * 100) / 100 : null);
/** Writes what a source returned. New rows and changed rows are both re-assessed. */
export async function storeJobs(sourceId: string, drafts: JobDraft[], o: { listing: "open" | "not_checked" }): Promise<{ inserted: number; ids: string[] }> {
  const good = [...new Map(drafts.filter((d) => d.title && safeUrl(d.url) && safeUrl(d.applyUrl)).map((d) => [d.externalId, d])).values()];
  let inserted = 0;
  const ids: string[] = [];
  for (let i = 0; i < good.length; i += 100) {
    const rows = good.slice(i, i + 100).map((d) => ({
      external_id: d.externalId, board_token: d.boardToken ?? null, company_name: d.companyName.slice(0, 200), normalized: normaliseCompany(d.companyName), domain: d.companyDomain ?? null, title: d.title.slice(0, 300), description: d.description.slice(0, 40_000),
      department: d.department ?? null, location: d.location?.slice(0, 300) ?? null, country: d.country ?? null, city: d.city ?? null, workplace_type: d.workplace ?? null, employment_type: d.employment ?? null, experience_level: d.level ?? null,
      salary_min: pay(d.salaryMin), salary_max: pay(d.salaryMax), salary_currency: d.salaryCurrency ?? null, salary_period: d.salaryPeriod && PERIODS.includes(d.salaryPeriod) ? d.salaryPeriod : null, salary_estimated: d.salaryEstimated ?? false, visa_sponsorship: mentionsSponsorship(d.description),
      tags: d.tags ?? [], url: safeUrl(d.url), apply_url: safeUrl(d.applyUrl), questions: d.questions ?? null, posted_at: d.postedAt ?? null, source_updated_at: d.updatedAt ?? null, expires_at: d.expiresAt ?? null, dedupe_key: dedupeKey(d),
    }));
    await transaction(async (t) => {
      await t.all(sql`insert into companies (name, normalized_name, domain, website)
        select distinct on (r.normalized) r.company_name, r.normalized, null, null from jsonb_to_recordset(${json(rows)}) as r(company_name text, normalized text)
        where r.normalized <> '' and not exists (select 1 from companies c where c.normalized_name = r.normalized)`);
      await t.all(sql`update companies c set domain = r.domain, website = 'https://' || r.domain
        from (select distinct on (normalized) normalized, domain from jsonb_to_recordset(${json(rows)}) as x(normalized text, domain text) where domain is not null) r
        where c.normalized_name = r.normalized and c.domain is null and not exists (select 1 from companies o where o.domain = r.domain)`);
      const out = await t.all<{ id: string; fresh: boolean }>(sql`
        insert into jobs (source_id, external_id, board_token, company_id, company_name, title, description, department, location, country, city, workplace_type, employment_type, experience_level,
          salary_min, salary_max, salary_currency, salary_period, salary_estimated, visa_sponsorship, tags, url, apply_url, questions, posted_at, source_updated_at, expires_at, dedupe_key)
        select ${sourceId}, r.external_id, r.board_token, (select id from companies c where c.normalized_name = r.normalized and r.normalized <> '' order by c.domain is null, c.created_at limit 1), r.company_name, r.title, r.description, r.department, r.location,
          r.country, r.city, r.workplace_type, r.employment_type, r.experience_level, r.salary_min, r.salary_max, r.salary_currency, r.salary_period, r.salary_estimated, r.visa_sponsorship,
          array(select jsonb_array_elements_text(r.tags)), r.url, r.apply_url, nullif(r.questions, 'null'::jsonb), r.posted_at, r.source_updated_at, r.expires_at, r.dedupe_key
        from jsonb_to_recordset(${json(rows)}) as r(external_id text, board_token text, company_name text, normalized text, title text, description text, department text, location text, country text, city text, workplace_type text,
          employment_type text, experience_level text, salary_min numeric, salary_max numeric, salary_currency text, salary_period text, salary_estimated boolean, visa_sponsorship boolean, tags jsonb, url text, apply_url text, questions jsonb,
          posted_at timestamptz, source_updated_at timestamptz, expires_at timestamptz, dedupe_key text)
        on conflict (source_id, external_id) do update set company_id = excluded.company_id, title = excluded.title, description = excluded.description, department = excluded.department, location = excluded.location, country = excluded.country, city = excluded.city,
          workplace_type = excluded.workplace_type, employment_type = excluded.employment_type, experience_level = excluded.experience_level, salary_min = excluded.salary_min, salary_max = excluded.salary_max, salary_currency = excluded.salary_currency,
          salary_period = excluded.salary_period, salary_estimated = excluded.salary_estimated, visa_sponsorship = excluded.visa_sponsorship, tags = excluded.tags, url = excluded.url, apply_url = excluded.apply_url,
          questions = coalesce(excluded.questions, jobs.questions), posted_at = coalesce(excluded.posted_at, jobs.posted_at), source_updated_at = excluded.source_updated_at, expires_at = excluded.expires_at, dedupe_key = excluded.dedupe_key,
          last_seen_at = now(), closed_at = null
        returning id, (xmax = 0) as fresh`);
      ids.push(...out.map((r) => r.id));
      inserted += out.filter((r) => r.fresh).length;
      const idList = array(out.map((r) => r.id), "uuid");
      await t.all(sql`insert into job_sources (job_id, source_id, url) select id, source_id, url from jobs where id = any(${idList})
        on conflict (job_id, source_id, url) do update set last_seen_at = now()`);
      await dedupe(t, sql`dedupe_key in (select dedupe_key from jobs where id = any(${idList}))`);
      await assess(t, out.map((r) => r.id), o.listing);
    });
  }
  return { inserted, ids };
}

/** One canonical row per vacancy: the employer's own board wins, then whichever we saw first. */
export async function dedupe(t: Tx, where = sql`true`) {
  await t.all(sql`with ranked as (
      select j.id, first_value(j.id) over (partition by j.dedupe_key order by j.closed_at is not null, s.kind = 'aggregator', j.first_seen_at, j.id) as keep
      from jobs j join sources s on s.id = j.source_id where ${where})
    update jobs j set duplicate_of = nullif(r.keep, j.id) from ranked r where r.id = j.id and j.duplicate_of is distinct from nullif(r.keep, j.id)`);
}

async function assess(t: Tx, ids: string[], listing: "open" | "gone" | "unreachable" | "not_checked") {
  if (!ids.length) return [];
  const staleDays = await config("job_stale_days", 45, t);
  const rows = await t.all<{ id: string; source_id: string; kind: "ats_board" | "aggregator"; title: string; description: string; company_name: string; domain: string | null; cv: string | null; url: string; apply_url: string; posted_at: string | null; expires_at: string | null; own: boolean }>(sql`
    select j.id, j.source_id, s.kind, j.title, j.description, j.company_name, coalesce(c.domain, b.company_domain) as domain, c.verification_status as cv, j.url, j.apply_url, j.posted_at, j.expires_at,
      exists (select 1 from jobs o join sources os on os.id = o.source_id where o.dedupe_key = j.dedupe_key and o.id <> j.id and os.kind = 'ats_board' and o.closed_at is null) as own
    from jobs j join sources s on s.id = j.source_id left join companies c on c.id = j.company_id left join source_boards b on b.source_id = j.source_id and b.board_token = j.board_token
    where j.id = any(${array(ids, "uuid")})`);
  const results = rows.map((r) => ({
    id: r.id, ...verifyJob({
      source: { id: r.source_id, kind: r.kind }, title: r.title, description: r.description, companyName: r.company_name, companyDomain: r.domain, companyVerified: r.cv === "verified",
      url: r.url, applyUrl: r.apply_url, postedAt: r.posted_at, expiresAt: r.expires_at, listing, onEmployerBoard: r.own, staleDays,
    }),
  }));
  await t.all(sql`update jobs j set verification_status = r.status, verification_reasons = r.reasons, verified_at = now(), closed_at = case when r.status in ('closed','expired') then coalesce(j.closed_at, now()) else null end
    from jsonb_to_recordset(${json(results)}) as r(id uuid, status text, reasons jsonb) where j.id = r.id`);
  // History keeps only changes, not every routine re-check.
  await t.all(sql`insert into job_checks (job_id, status, reasons) select r.id, r.status, r.reasons from jsonb_to_recordset(${json(results)}) as r(id uuid, status text, reasons jsonb)
    where r.status is distinct from (select k.status from job_checks k where k.job_id = r.id order by k.checked_at desc limit 1)`);
  return results;
}

/** Gives the credit back when a vacancy turns out to be closed or fake before anything was sent. */
export async function settleDeadJobs(jobIds: string[], except: string | null = null) {
  if (!jobIds.length) return;
  const apps = await db.all<{ id: string; user_id: string; title: string; company_name: string; verification_status: string }>(sql`select a.id, a.user_id, j.title, j.company_name, j.verification_status
    from applications a join jobs j on j.id = a.job_id where a.job_id = any(${array(jobIds, "uuid")}) and a.id is distinct from ${except}::uuid and a.status in ('saved','preparing','ready_for_review','approved') and j.verification_status in ('closed','expired','suspicious')`);
  for (const a of apps) {
    const back = await refund(a.user_id, `pack:${a.id}`, `The vacancy is ${a.verification_status}`);
    await notify(a.user_id, { kind: "job", title: `${a.title} at ${a.company_name} is ${a.verification_status === "suspicious" ? "looking suspicious" : a.verification_status}`, body: back ? "You hadn't applied yet, so we've returned the credit you used on it." : "You may want to remove it from your list.", href: `/jobs/${jobIds.length === 1 ? jobIds[0] : ""}`, dedupeKey: `dead:${a.id}` });
  }
}

/* ------------------------------------------------------------- sources */

async function recordRun(sourceId: string, r: { userId?: string | null; searchId?: string; query?: unknown; status: string; found: number; inserted: number; error?: string | null; startedAt: Date }) {
  await db.all(sql`insert into source_runs (source_id, user_id, search_id, query, status, found, inserted, error, started_at, finished_at)
    values (${sourceId}, ${r.userId ?? null}, ${r.searchId ?? null}, ${json(r.query ?? {})}, ${r.status}, ${r.found}, ${r.inserted}, ${r.error ?? null}, ${r.startedAt}, now())`);
  await db.all(sql`update sources set last_run_at = now(), last_status = ${r.status}, last_error = ${r.error ?? null} where id = ${sourceId}`);
}
const reason = (e: unknown) => (e instanceof AppError || (e instanceof Error && e.name === "ProviderError") ? (e as Error).message : "It couldn't be searched.");

export async function syncBoard(boardId: string): Promise<{ found: number; inserted: number; closed: number }> {
  const b = await db.one<{ id: string; source_id: string; board_token: string; company_name: string; company_domain: string | null; last_count: number | null }>(sql`select b.* from source_boards b join sources s on s.id = b.source_id where b.id = ${boardId} and b.enabled and s.enabled`);
  if (!b) return { found: 0, inserted: 0, closed: 0 };
  try {
    const drafts = (await BOARDS[b.source_id]!.list(b.board_token, b.company_name)).map((d) => ({ ...d, companyDomain: b.company_domain }));
    // A board that suddenly empties is more likely a fault than a hiring freeze.
    if (!drafts.length && (b.last_count ?? 0) > 5) throw new Error(`${b.company_name}'s board came back empty, so nothing was changed.`);
    const { inserted } = await storeJobs(b.source_id, drafts, { listing: "open" });
    const gone = await db.all<{ id: string }>(sql`select id from jobs where source_id = ${b.source_id} and board_token = ${b.board_token} and closed_at is null and not (external_id = any(${array(drafts.map((d) => d.externalId))}))`);
    await transaction((t) => assess(t, gone.map((g) => g.id), "gone"));
    await settleDeadJobs(gone.map((g) => g.id));
    await db.all(sql`update source_boards set last_synced_at = now(), last_status = 'ok', last_error = null, last_count = ${drafts.length} where id = ${b.id}`);
    return { found: drafts.length, inserted, closed: gone.length };
  } catch (e) {
    await db.all(sql`update source_boards set last_status = 'failed', last_error = ${(e instanceof Error ? e.message : String(e)).slice(0, 500)} where id = ${b.id}`);
    throw e;
  }
}

export interface SourceResult { source: SourceId; name: string; status: "ok" | "partial" | "failed" | "not_configured"; found: number; inserted: number; note: string | null; checkedAt: string; cached: boolean }

/** Searches one source now. The caller runs these side by side and shows each result as it lands. */
export async function searchSource(userId: string, sourceId: SourceId, q: JobQuery, searchId: string = randomUUID()): Promise<SourceResult> {
  const src = await db.one<{ name: string; enabled: boolean; kind: string }>(sql`select name, enabled, kind from sources where id = ${sourceId}`);
  if (!src?.enabled) throw new AppError(503, "source_disabled", "That source is switched off.");
  const startedAt = new Date();
  const base = { source: sourceId, name: src.name, checkedAt: startedAt.toISOString(), cached: false };

  if (src.kind === "ats_board") {
    const boards = await db.all<{ id: string; company_name: string; stale: boolean; last_synced_at: string | null; last_count: number | null }>(sql`select id, company_name, last_synced_at, last_count,
      (last_synced_at is null or last_synced_at < now() - interval '6 hours') as stale from source_boards where source_id = ${sourceId} and enabled order by last_synced_at nulls first`);
    const stale = boards.filter((b) => b.stale);
    let inserted = 0;
    const failed: string[] = [];
    const queue = [...stale];
    await Promise.all(Array.from({ length: 3 }, async () => {
      for (let b = queue.shift(); b; b = queue.shift()) {
        try { inserted += (await syncBoard(b.id)).inserted; } catch { failed.push(b.company_name); }
      }
    }));
    const total = (await db.one<{ n: number }>(sql`select coalesce(sum(last_count), 0)::int as n from source_boards where source_id = ${sourceId} and enabled`))!.n;
    const status = failed.length === boards.length && boards.length ? "failed" : failed.length ? "partial" : "ok";
    const note = failed.length ? `Couldn't read ${failed.join(", ")}.` : `Covers ${boards.length} companies' boards.`;
    if (stale.length) await recordRun(sourceId, { userId, searchId, query: q, status, found: total, inserted, error: failed.length ? note : null, startedAt });
    const checkedAt = stale.length ? base.checkedAt : boards.map((b) => b.last_synced_at!).sort()[0] ?? base.checkedAt;
    return { ...base, checkedAt, status, found: total, inserted, note, cached: !stale.length };
  }

  const recent = await db.one<{ status: "ok" | "partial"; found: number; error: string | null; finished_at: string }>(sql`select status, found, error, finished_at from source_runs where source_id = ${sourceId} and query = ${json(q)}
    and status in ('ok','partial') and finished_at > now() - interval '1 hour' order by finished_at desc limit 1`);
  if (recent) return { ...base, status: recent.status, found: recent.found, inserted: 0, note: recent.error, checkedAt: recent.finished_at, cached: true };
  try {
    const r = await metered({ userId, provider: sourceId, operation: "search" }, async () => {
      const value = await SEARCHES[sourceId]!.search(q);
      return { value, units: { results: value.jobs.length } };
    });
    const { inserted } = await storeJobs(sourceId, r.jobs, { listing: "not_checked" });
    const status = r.partial ? "partial" : "ok";
    await recordRun(sourceId, { userId, searchId, query: q, status, found: r.jobs.length, inserted, error: r.partial, startedAt });
    return { ...base, status, found: r.jobs.length, inserted, note: r.partial ?? null };
  } catch (e) {
    const status = e instanceof AppError && e.code === "provider_not_configured" ? "not_configured" : "failed";
    const note = reason(e);
    await recordRun(sourceId, { userId, searchId, query: q, status, found: 0, inserted: 0, error: note, startedAt });
    return { ...base, status, found: 0, inserted: 0, note };
  }
}

export interface Source { id: SourceId; name: string; kind: string; coverage: string; enabled: boolean; requires_credentials: boolean; last_run_at: string | null; last_status: string | null; last_error: string | null; docs_url: string | null; boards: { id: string; company: string; token: string; synced: string | null; status: string | null; error: string | null; count: number | null; enabled: boolean }[] }
export const listSources = () => db.all<Source>(sql`select s.*, coalesce((select jsonb_agg(jsonb_build_object('id', b.id, 'company', b.company_name, 'token', b.board_token, 'synced', b.last_synced_at, 'status', b.last_status, 'error', b.last_error, 'count', b.last_count, 'enabled', b.enabled) order by b.company_name)
  from source_boards b where b.source_id = s.id), '[]') as boards from sources s order by s.sort`);

/* ------------------------------------------------------------- reading */

const COLUMNS = sql`j.id, j.source_id, s.name as source_name, j.board_token, j.company_id, j.company_name, c.domain as company_domain, j.title, j.department, j.location, j.country, j.city, j.workplace_type, j.employment_type, j.experience_level,
  j.salary_min, j.salary_max, j.salary_currency, j.salary_period, j.salary_estimated, j.url, j.apply_url, j.posted_at, j.expires_at, j.last_seen_at, j.closed_at, j.verification_status, j.verification_reasons, j.verified_at,
  exists (select 1 from saved_jobs v where v.job_id = j.id) as saved, a.id as application_id, a.status as application_status, a.prepare_error, j.description`;
const FROM = sql`from jobs j join sources s on s.id = j.source_id left join companies c on c.id = j.company_id left join applications a on a.job_id = j.id`;

export interface JobFilters {
  q?: string; company?: string; country?: string; city?: string; workplace?: string[]; employment?: string[]; level?: string[]; salaryMin?: number; salaryCurrency?: string; days?: number;
  status?: string[]; source?: string; industry?: string; saved?: boolean; /** Saved, or already on the tracker. */ mine?: boolean; /** Only those at this point on the tracker. */ stage?: string; sort?: "best" | "newest" | "match"; page?: number;
}
export type ListedJob = Omit<JobRow, "description"> & { snippet: string; match: { score: number | null; recommendation: Match["recommendation"]; matched: string[]; missing: string[] } };
const PAGE = 20;
export const toMatchJob = (j: JobRow): MatchJob => ({
  title: j.title, description: j.description, country: j.country, city: j.city, workplace: j.workplace_type, employment: j.employment_type, level: j.experience_level,
  salaryMin: j.salary_min, salaryMax: j.salary_max, salaryCurrency: j.salary_currency, salaryPeriod: j.salary_period,
});
const like = (s: string) => `%${s.replace(/[\\%_]/g, "\\$&")}%`;

export async function listJobs(userId: string, f: JobFilters): Promise<{ jobs: ListedJob[]; total: number; page: number; pages: number }> {
  const w = [sql`j.duplicate_of is null`];
  if (f.status?.length) w.push(sql`j.verification_status = any(${array(f.status)})`);
  else if (!f.saved && !f.mine && !f.stage) w.push(sql`j.closed_at is null and j.verification_status <> 'suspicious'`);
  if (f.q) w.push(sql`j.search @@ websearch_to_tsquery('english', ${f.q})`);
  if (f.company) w.push(sql`j.company_name ilike ${like(f.company)}`);
  if (f.industry) w.push(sql`(c.industry ilike ${like(f.industry)} or j.department ilike ${like(f.industry)})`);
  if (f.country) w.push(sql`(j.country = ${f.country} or (j.country is null and j.workplace_type = 'remote'))`);
  if (f.city) w.push(sql`(j.city ilike ${like(f.city)} or j.location ilike ${like(f.city)})`);
  if (f.workplace?.length) w.push(sql`j.workplace_type = any(${array(f.workplace)})`);
  if (f.employment?.length) w.push(sql`j.employment_type = any(${array(f.employment)})`);
  if (f.level?.length) w.push(sql`j.experience_level = any(${array(f.level)})`);
  if (f.source) w.push(sql`j.source_id = ${f.source}`);
  if (f.days) w.push(sql`j.posted_at > now() - make_interval(days => ${f.days}::int)`);
  if (f.salaryMin) w.push(sql`coalesce(j.salary_max, j.salary_min) * case j.salary_period when 'month' then 12 when 'week' then 52 when 'day' then 260 when 'hour' then 2080 else 1 end >= ${f.salaryMin}::bigint and j.salary_currency = ${f.salaryCurrency ?? "INR"}`);
  if (f.saved) w.push(sql`exists (select 1 from saved_jobs v where v.job_id = j.id)`);
  if (f.mine) w.push(sql`(a.id is not null or exists (select 1 from saved_jobs v where v.job_id = j.id))`);
  if (f.stage) w.push(sql`a.status = ${f.stage}`);
  const where = join(w, " and ");
  const page = Math.max(1, f.page ?? 1), profile = await matchProfile(userId);
  const rank = f.q ? sql`ts_rank(j.search, websearch_to_tsquery('english', ${f.q})) desc,` : empty;
  const byMatch = f.sort === "match";
  const { rows, total } = await asUser(userId, async (t) => ({
    total: (await t.one<{ n: number }>(sql`select count(*)::int as n ${FROM} where ${where}`))!.n,
    // Match is worked out per person, so ranking by it looks at the 400 newest results.
    rows: await t.all<JobRow>(sql`select ${COLUMNS} ${FROM} where ${where} order by ${f.sort === "newest" || byMatch ? empty : rank} j.posted_at desc nulls last, j.id limit ${byMatch ? 400 : PAGE}::int offset ${byMatch ? 0 : (page - 1) * PAGE}::int`),
  }));
  let listed = rows.map(({ description, ...j }) => {
    const m = matchJob(profile, toMatchJob({ ...j, description }));
    return { ...j, snippet: snippet(description), match: { score: m.score, recommendation: m.recommendation, matched: m.matched.map((x) => x.name), missing: m.missing.filter((x) => x.required).map((x) => x.name) } };
  });
  if (byMatch) listed = listed.sort((a, b) => (b.match.score ?? -1) - (a.match.score ?? -1)).slice((page - 1) * PAGE, page * PAGE);
  return { jobs: listed, total, page, pages: Math.max(1, Math.ceil((byMatch ? Math.min(total, 400) : total) / PAGE)) };
}
const ROLE_HEADING = /^(about (the|this) (role|job|position|team)|what you(['’]ll| will) (do|be doing|own)|the (role|opportunity|job)|(your |key |main |core )?responsibilities|role (overview|summary)|job (description|summary)|in this role)\b/i;
/** The first words about the work itself, skipping past the usual words about the company. */
function snippet(d: string) {
  const lines = d.split("\n").map((l) => l.replace(/^\s*(?:•|[-–*](?=\s))\s*/, "").trim()), h = lines.findIndex((l) => l.length < 70 && ROLE_HEADING.test(l));
  const s = lines.slice(h + 1).filter((l) => l.length > 40).map((l) => (/[.!?:;,]$/.test(l) ? l : `${l}.`)).join(" ").slice(0, 400);
  return s.length > 220 ? `${s.slice(0, 220).replace(/\s\S*$/, "")}…` : s;
}

export type JobDetail = JobRow & { questions: JobQuestion[] | null; tags: string[]; match: Match; sources: { name: string; url: string; last_seen_at: string }[]; checks: { status: JobStatus; checked_at: string }[] };
export async function getJob(userId: string, id: string): Promise<JobDetail> {
  const profile = await matchProfile(userId);
  const r = await asUser(userId, async (t) => {
    const j = await t.one<JobRow & { questions: JobQuestion[] | null; tags: string[] }>(sql`select ${COLUMNS}, j.questions, j.tags ${FROM} where j.id = ${id}`);
    if (!j) throw notFound("That job");
    return {
      j, sources: await t.all<{ name: string; url: string; last_seen_at: string }>(sql`select s.name, js.url, js.last_seen_at from jobs o join job_sources js on js.job_id = o.id join sources s on s.id = js.source_id where o.id = ${id} or o.duplicate_of = ${id} order by s.sort`),
      checks: await t.all<{ status: JobStatus; checked_at: string }>(sql`select status, checked_at from job_checks where job_id = ${id} order by checked_at desc limit 10`),
    };
  });
  const match = matchJob(profile, toMatchJob(r.j));
  await db.all(sql`insert into job_matches (user_id, job_id, score, breakdown) values (${userId}, ${id}, ${match.score}, ${json(match)}) on conflict (user_id, job_id) do update set score = excluded.score, breakdown = excluded.breakdown, computed_at = now()`);
  return { ...r.j, match, sources: r.sources, checks: r.checks };
}

/** Saving also puts the job on the tracker, so nothing saved gets lost. */
export async function saveJobs(userId: string, ids: string[], saved: boolean): Promise<number> {
  return asUser(userId, async (t) => {
    const list = array(ids, "uuid");
    if (!saved) {
      await t.all(sql`delete from applications where job_id = any(${list}) and status = 'saved'`);
      return (await t.all(sql`delete from saved_jobs where job_id = any(${list}) returning job_id`)).length;
    }
    await t.all(sql`insert into applications (user_id, job_id) select ${userId}, id from jobs where id = any(${list}) on conflict (user_id, job_id) do nothing`);
    return (await t.all(sql`insert into saved_jobs (user_id, job_id) select ${userId}, id from jobs where id = any(${list}) on conflict do nothing returning job_id`)).length;
  });
}

/* -------------------------------------------------------- re-checking */

const CLOSED_TEXT = /(no longer (available|accepting|open)|position (has been|is) (filled|closed)|job (has )?(expired|closed)|this (job|posting|vacancy) (is closed|has expired|has been removed)|stelle ist nicht mehr)/i;
/** While an application is being prepared, that work tells its owner itself: `except` keeps them from hearing it twice. */
export async function recheckJob(jobId: string, except: string | null = null): Promise<{ status: JobStatus; reasons: Reason[] }> {
  const j = await db.one<{ source_id: string; kind: string; board_token: string | null; external_id: string; url: string }>(sql`select j.source_id, s.kind, j.board_token, j.external_id, j.url from jobs j join sources s on s.id = j.source_id where j.id = ${jobId}`);
  if (!j) throw notFound("That job");
  let listing: "open" | "gone" | "unreachable" | "not_checked" = "unreachable";
  try {
    if (j.kind === "ats_board") {
      const r = await BOARDS[j.source_id]!.check(j.board_token!, j.external_id);
      listing = r.open ? "open" : "gone";
      if (r.open) await db.all(sql`update jobs set last_seen_at = now(), questions = coalesce(${r.questions ? json(r.questions) : null}, questions) where id = ${jobId}`);
    } else {
      const u = new URL(j.url);
      const robots = await safeFetch(`${u.origin}/robots.txt`, { accept: "text/plain", maxBytes: 200_000 }).catch(() => null);
      if (robots && robots.status < 300 && !robotsAllows(robots.text, u.pathname)) listing = "not_checked";
      else {
        const p = await safeFetch(j.url);
        listing = p.status === 404 || p.status === 410 ? "gone" : p.status >= 400 ? "unreachable" : CLOSED_TEXT.test(htmlToText(p.text).slice(0, 8000)) ? "gone" : "open";
      }
    }
  } catch { listing = "unreachable"; }
  const [r] = await transaction((t) => assess(t, [jobId], listing));
  await settleDeadJobs([jobId], except);
  return { status: r!.status, reasons: r!.reasons };
}
/** Jobs people care about, oldest check first. */
export const jobsDueRecheck = () => db.all<{ id: string }>(sql`select j.id from jobs j where j.closed_at is null and j.verified_at < now() - interval '1 day'
  and exists (select 1 from applications a where a.job_id = j.id and a.status in ('saved','preparing','ready_for_review','approved')) order by j.verified_at limit 100`);
/** Aggregators don't tell us when a listing goes, so unseen ones are retired after their stale window. */
export async function expireOldJobs() {
  const rows = await db.all<{ id: string }>(sql`select id from jobs where closed_at is null and expires_at < now() limit 500`);
  await transaction((t) => assess(t, rows.map((r) => r.id), "not_checked"));
  await settleDeadJobs(rows.map((r) => r.id));
}
export const applyHost = (url: string) => domainOf(url);
