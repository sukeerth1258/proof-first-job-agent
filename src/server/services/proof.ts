import "server-only";
import { canonicalSkill } from "@/lib/skills";
import { normalise } from "@/lib/text";
import type { ClaimData, ClaimInput, ClaimKind } from "@/lib/profile";
import { asUser, db, transaction, type Tx } from "../db";
import { badRequest, notFound } from "../errors";
import { robotsAllows, safeFetch } from "../net/safe-fetch";
import { htmlToText } from "@/lib/text";
import { audit } from "../ops";
import { enqueue } from "../queue";
import { array, json, sql } from "../sql";
import { github, githubLogin } from "./profile";

export type ClaimStatus = "verified" | "user_confirmed" | "unverified" | "needs_evidence" | "rejected";
export interface Evidence { id: string; type: "url" | "file" | "github_repo" | "note"; title: string; url: string | null; document_id: string | null; note: string | null; check_status: "unchecked" | "supports" | "reachable" | "unreachable"; check_detail: string | null; checked_at: string | null }
export interface Claim {
  id: string; kind: ClaimKind; title: string; description: string; data: ClaimData; status: ClaimStatus; confidence: number; origin: "user" | "resume" | "github" | "linkedin";
  source_quote: string | null; user_confirmed_at: string | null; last_verified_at: string | null; updated_at: string; evidence: Evidence[];
}

export const listClaims = (userId: string) => asUser(userId, (t) => t.all<Claim>(sql`
  select c.id, c.kind, c.title, c.description, c.data, c.status, c.confidence, c.origin, c.source_quote, c.user_confirmed_at, c.last_verified_at, c.updated_at,
    coalesce((select jsonb_agg(jsonb_build_object('id', e.id, 'type', e.type, 'title', e.title, 'url', e.url, 'document_id', e.document_id, 'note', e.note,
      'check_status', e.check_status, 'check_detail', e.check_detail, 'checked_at', e.checked_at) order by e.created_at) from evidence e where e.claim_id = c.id), '[]') as evidence
  from claims c order by c.status = 'rejected', c.kind, coalesce(c.data->>'end', '9999') desc, coalesce(c.data->>'start','') desc, c.created_at`));

/** What a person types about themselves is confirmed by them typing it. What we read elsewhere is not. */
export async function addClaim(userId: string, input: ClaimInput): Promise<string> {
  const title = input.kind === "skill" ? canonicalSkill(input.title) : input.title;
  if (input.kind === "skill") {
    const same = await asUser(userId, (t) => t.one<{ id: string }>(sql`update claims set status = case when status = 'verified' then status else 'user_confirmed' end,
      user_confirmed_at = coalesce(user_confirmed_at, now()) where kind = 'skill' and lower(title) = lower(${title}) returning id`));
    if (same) return same.id;
  }
  const r = await asUser(userId, (t) => t.one<{ id: string }>(sql`insert into claims (user_id, kind, title, description, data, status, confidence, origin, user_confirmed_at)
    values (${userId}, ${input.kind}, ${title}, ${input.description}, ${json(input.data)}, 'user_confirmed', 0.8, 'user', now()) returning id`));
  return r!.id;
}
export async function updateClaim(userId: string, id: string, input: ClaimInput) {
  // Editing the substance of a claim undoes any verification of the old wording.
  const r = await asUser(userId, (t) => t.one(sql`update claims set title = ${input.title}, description = ${input.description}, data = ${json(input.data)}, status = 'user_confirmed',
    confidence = 0.8, user_confirmed_at = now(), last_verified_at = null where id = ${id} returning id`));
  if (!r) throw notFound("That claim");
}
export async function decideClaims(userId: string, ids: string[], decision: "confirm" | "reject" | "needs_evidence" | "delete"): Promise<number> {
  const rows = await asUser(userId, (t) => {
    const match = sql`id = any(${array(ids, "uuid")})`;
    if (decision === "delete") return t.all<{ id: string }>(sql`delete from claims where ${match} returning id`);
    if (decision === "confirm") return t.all<{ id: string }>(sql`update claims set status = 'user_confirmed', confidence = greatest(confidence, 0.8), user_confirmed_at = now() where ${match} and status <> 'verified' returning id`);
    return t.all<{ id: string }>(sql`update claims set status = ${decision === "reject" ? "rejected" : "needs_evidence"} where ${match} returning id`);
  });
  await audit("user", `claim.${decision}`, { userId, detail: { ids: rows.map((r) => r.id) } });
  if (decision === "confirm") {
    const ev = await asUser(userId, (t) => t.all<{ id: string }>(sql`select id from evidence where claim_id = any(${array(ids, "uuid")}) and type in ('url','github_repo')`));
    for (const e of ev) await enqueue("check_evidence", { evidenceId: e.id }, { userId, key: `evidence:${e.id}` });
  }
  return rows.length;
}

export async function addEvidence(userId: string, claimId: string, e: { type: "url" | "file" | "note"; title: string; url?: string | null; documentId?: string | null; note?: string | null }) {
  const repo = e.type === "url" && e.url?.match(/^https:\/\/(?:www\.)?github\.com\/([\w-]+)\/([\w.-]+)/);
  const r = await asUser(userId, async (t) => {
    if (!(await t.one(sql`select 1 from claims where id = ${claimId}`))) throw notFound("That claim");
    return t.one<{ id: string }>(sql`insert into evidence (user_id, claim_id, type, title, url, document_id, note)
      values (${userId}, ${claimId}, ${repo ? "github_repo" : e.type}, ${e.title}, ${e.url ?? null}, ${e.documentId ?? null}, ${e.note ?? null}) returning id`);
  });
  if (e.type === "url") await enqueue("check_evidence", { evidenceId: r!.id }, { userId, key: `evidence:${r!.id}` });
  return r!.id;
}
export async function removeEvidence(userId: string, id: string) {
  const e = await asUser(userId, (t) => t.one<{ claim_id: string }>(sql`delete from evidence where id = ${id} returning claim_id`));
  if (!e) throw notFound("That evidence");
  await settle(e.claim_id);
}
export async function recheckEvidence(userId: string, id: string) {
  if (!(await asUser(userId, (t) => t.one(sql`select 1 from evidence where id = ${id} and type in ('url','github_repo')`)))) throw badRequest("Only links can be re-checked.");
  await enqueue("check_evidence", { evidenceId: id }, { userId, key: `evidence:${id}` });
}

/** A confirmed claim is verified while at least one piece of evidence supports it. */
async function settle(claimId: string, t: Tx = db) {
  await t.all(sql`update claims c set
      status = case when s.n > 0 and c.status in ('user_confirmed','verified') then 'verified' when s.n = 0 and c.status = 'verified' then 'user_confirmed' else c.status end,
      confidence = case when s.n > 0 and c.status in ('user_confirmed','verified') then 0.95 when c.status = 'verified' then 0.8 else c.confidence end,
      last_verified_at = case when s.n > 0 then now() else c.last_verified_at end
    from (select count(*)::int as n from evidence where claim_id = ${claimId} and check_status = 'supports') s where c.id = ${claimId}`);
}

export async function checkEvidence(evidenceId: string) {
  const e = await db.one<{ id: string; type: string; url: string; claim_id: string; title: string; data: ClaimData; full_name: string; github_url: string | null; github_verified_at: string | null }>(sql`
    select e.id, e.type, e.url, e.claim_id, c.title, c.data, p.full_name, p.github_url, p.github_verified_at
    from evidence e join claims c on c.id = e.claim_id join profiles p on p.user_id = e.user_id where e.id = ${evidenceId} and e.url is not null`);
  if (!e) return;
  let status: Evidence["check_status"], detail: string;
  if (e.type === "github_repo") {
    const [, owner, name] = e.url.match(/github\.com\/([\w-]+)\/([\w.-]+)/)!;
    const { data, status: http } = await github<{ fork: boolean; owner: { login: string }; pushed_at: string }>(`/repos/${owner}/${name!.replace(/\.git$/, "")}`, [404, 451]);
    const mine = e.github_verified_at && githubLogin(e.github_url)?.toLowerCase() === owner!.toLowerCase();
    if (http !== 200) [status, detail] = ["unreachable", "GitHub has no public repository at this address."];
    else if (mine && !data.fork) [status, detail] = ["supports", `It's your own repository, last updated ${data.pushed_at.slice(0, 10)}.`];
    else if (data.fork) [status, detail] = ["reachable", "The repository is a fork, so it doesn't show your own work by itself."];
    else [status, detail] = ["reachable", e.github_verified_at ? `The repository belongs to ${owner}, not to your verified account.` : "The repository is public. Verify your GitHub account to count it as proof."];
  } else {
    try {
      const u = new URL(e.url);
      const robots = await safeFetch(`${u.origin}/robots.txt`, { accept: "text/plain", maxBytes: 200_000 }).catch(() => null);
      if (robots && robots.status < 300 && !robotsAllows(robots.text, u.pathname)) [status, detail] = ["reachable", "The site asks automated tools not to read this page, so we didn't."];
      else {
        const page = await safeFetch(e.url);
        const body = normalise(htmlToText(page.text)), name = normalise(e.full_name);
        const words = normalise(`${e.title} ${e.data.organisation ?? ""}`).split(" ").filter((w) => w.length > 3);
        const found = words.filter((w) => body.includes(w)).length;
        if (page.status >= 400) [status, detail] = ["unreachable", `The page answered with an error (${page.status}).`];
        else if (name.includes(" ") && body.includes(name) && words.length && found / words.length >= 0.5) [status, detail] = ["supports", "The page names you and mentions this claim."];
        else [status, detail] = ["reachable", body.includes(name) ? "The page names you but doesn't clearly mention this claim." : "The page opens, but we couldn't find your name on it."];
      }
    } catch {
      [status, detail] = ["unreachable", "We couldn't open this page."];
    }
  }
  await transaction(async (t) => {
    await t.all(sql`update evidence set check_status = ${status}, check_detail = ${detail}, checked_at = now() where id = ${e.id}`);
    await settle(e.claim_id, t);
  });
}

/** Adds a claim read from somewhere else. It stays unusable until the person confirms it. */
export async function suggestClaim(userId: string, c: ClaimInput & { origin: "resume" | "github" | "linkedin"; documentId?: string; quote?: string; confidence: number; evidence?: { title: string; url: string } }): Promise<boolean> {
  const title = c.kind === "skill" ? canonicalSkill(c.title) : c.title;
  return transaction(async (t) => {
    const dup = await t.one(sql`select 1 from claims where user_id = ${userId} and kind = ${c.kind} and lower(title) = lower(${title}) and coalesce(lower(data->>'organisation'),'') = ${(c.data.organisation ?? "").toLowerCase()}`);
    if (dup) return false;
    const r = await t.one<{ id: string }>(sql`insert into claims (user_id, kind, title, description, data, status, confidence, origin, source_document_id, source_quote)
      values (${userId}, ${c.kind}, ${title}, ${c.description}, ${json(c.data)}, 'unverified', ${c.confidence}, ${c.origin}, ${c.documentId ?? null}, ${c.quote ?? null}) returning id`);
    if (c.evidence) await t.all(sql`insert into evidence (user_id, claim_id, type, title, url) values (${userId}, ${r!.id}, 'github_repo', ${c.evidence.title}, ${c.evidence.url})`);
    return true;
  });
}

interface Repo { name: string; html_url: string; description: string | null; fork: boolean; archived: boolean; language: string | null; topics?: string[]; homepage: string | null; pushed_at: string; created_at: string }
export async function importGithub(userId: string): Promise<{ added: number; found: number }> {
  const p = await db.one<{ github_url: string | null }>(sql`select github_url from profiles where user_id = ${userId}`);
  const login = githubLogin(p?.github_url ?? null);
  if (!login) throw badRequest("Add your GitHub profile address first, like https://github.com/yourname.");
  const { data, status } = await github<Repo[]>(`/users/${login}/repos?sort=pushed&per_page=50&type=owner`, [404]);
  if (status === 404) throw badRequest(`GitHub has no account called ${login}.`);
  const own = data.filter((r) => !r.fork).slice(0, 20);
  let added = 0;
  for (const r of own) {
    const tech = [...new Set([r.language, ...(r.topics ?? [])].filter((x): x is string => !!x).map(canonicalSkill))].slice(0, 12);
    if (await suggestClaim(userId, {
      kind: "project", title: r.name.replace(/[-_]/g, " ").slice(0, 300), description: r.description?.slice(0, 1000) ?? "", origin: "github", confidence: 0.7,
      data: { url: r.html_url, tech, start: r.created_at.slice(0, 7), end: r.pushed_at.slice(0, 7) }, evidence: { title: `github.com/${login}/${r.name}`, url: r.html_url },
    })) added++;
  }
  return { added, found: own.length };
}
