import "server-only";
import { applyPattern, detectPattern } from "@/lib/email-pattern";
import { familyOf, relevance, targetTitles, type Family } from "@/lib/roles";
import { emailHash } from "../crypto";
import { asUser, db, transaction, type Tx } from "../db";
import { isConfigured } from "../env";
import { AppError, badRequest, conflict, notConfigured, notFound, OptedOutError, ProviderError } from "../errors";
import { assertNotStopped, audit, metered, withCredit } from "../ops";
import * as hunter from "../providers/contacts/hunter";
import { apolloFind, snovFind, snovVerify } from "../providers/contacts/others";
import type { EmailStatus, FoundEmail, FoundPerson } from "../providers/contacts/types";
import { array, json, sql } from "../sql";
import { getCompany } from "./companies";

export interface ContactEmail { id: string; email: string; origin: "public" | "provider" | "inferred" | "user"; provider: string | null; source_url: string | null; method: string; status: EmailStatus; confidence: number | null; last_checked_at: string | null }
export interface Contact {
  id: string; company_id: string; company_name: string; company_domain: string | null; full_name: string; title: string | null; department: string | null; profile_url: string | null; relevance_tier: number | null; confidence: number; saved: boolean; last_checked_at: string;
  emails: ContactEmail[]; sources: { kind: string; url: string | null; quote: string | null; found_at: string }[]; blocked: boolean;
}
const SELECT = sql`select c.id, c.company_id, co.name as company_name, co.domain as company_domain, c.full_name, c.title, c.department, c.profile_url, c.relevance_tier, c.confidence, c.saved, c.last_checked_at,
  coalesce((select jsonb_agg(jsonb_build_object('id', e.id, 'email', e.email, 'origin', e.origin, 'provider', e.provider, 'source_url', e.source_url, 'method', e.method, 'status', e.status, 'confidence', e.confidence, 'last_checked_at', e.last_checked_at)
    order by array_position(array['valid','accept_all','unknown','unverified','invalid'], e.status), e.origin) from contact_emails e where e.contact_id = c.id), '[]') as emails,
  coalesce((select jsonb_agg(jsonb_build_object('kind', s.kind, 'url', s.url, 'quote', s.quote, 'found_at', s.found_at) order by s.found_at) from contact_sources s where s.contact_id = c.id), '[]') as sources
  from contacts c join companies co on co.id = c.company_id`;

async function withBlocks(userId: string, rows: Omit<Contact, "blocked">[]): Promise<Contact[]> {
  const hashes = new Map(rows.flatMap((r) => r.emails.map((e) => [e.email, emailHash(e.email)])));
  const hit = new Set((await db.all<{ email_hash: string }>(sql`select email_hash from do_not_contact where email_hash = any(${array([...hashes.values()])}) and (user_id is null or user_id = ${userId})`)).map((r) => r.email_hash));
  return rows.map((r) => ({ ...r, blocked: r.emails.some((e) => hit.has(hashes.get(e.email)!)) }));
}
export async function listContacts(userId: string, o: { companyId?: string; q?: string; status?: string; saved?: boolean; ids?: string[] } = {}): Promise<Contact[]> {
  const q = o.q ? `%${o.q.replace(/[\\%_]/g, "\\$&")}%` : null;
  const rows = await asUser(userId, (t) => t.all<Omit<Contact, "blocked">>(sql`${SELECT} where true
    ${o.companyId ? sql`and c.company_id = ${o.companyId}` : sql``} ${o.ids ? sql`and c.id = any(${array(o.ids, "uuid")})` : sql``} ${q ? sql`and (c.full_name ilike ${q} or c.title ilike ${q} or co.name ilike ${q})` : sql``}
    ${o.saved ? sql`and c.saved` : sql``} ${o.status ? sql`and exists (select 1 from contact_emails e where e.contact_id = c.id and e.status = ${o.status})` : sql``}
    order by c.relevance_tier nulls last, c.confidence desc, c.full_name limit 200`));
  return withBlocks(userId, rows);
}
export async function getContact(userId: string, id: string): Promise<Contact> {
  const r = (await listContacts(userId, { ids: [id] }))[0];
  if (!r) throw notFound("That contact");
  return r;
}

async function keep(t: Tx, userId: string, companyId: string, p: Omit<FoundPerson, "email" | "published">, family: Family, src: { kind: string; url: string | null; quote?: string | null }, confidence: number): Promise<string> {
  const tier = relevance(p.title, family)?.tier ?? null;
  const r = await t.one<{ id: string }>(sql`insert into contacts (user_id, company_id, full_name, title, department, profile_url, relevance_tier, confidence)
    values (${userId}, ${companyId}, ${p.name.slice(0, 200)}, ${p.title?.slice(0, 200) ?? null}, ${p.department}, ${p.profileUrl}, ${tier}, ${confidence})
    on conflict (user_id, company_id, full_name) do update set title = coalesce(excluded.title, contacts.title), department = coalesce(excluded.department, contacts.department), profile_url = coalesce(excluded.profile_url, contacts.profile_url),
      relevance_tier = excluded.relevance_tier, confidence = greatest(excluded.confidence, contacts.confidence), last_checked_at = now() returning id`);
  await t.all(sql`insert into contact_sources (user_id, contact_id, kind, url, quote) values (${userId}, ${r!.id}, ${src.kind}, ${src.url}, ${src.quote ?? null}) on conflict (contact_id, kind, url) do update set found_at = now(), quote = excluded.quote`);
  return r!.id;
}
/** Never downgrades: an address someone published stays "public" even if a provider also returns it. */
async function keepEmail(t: Tx, userId: string, contactId: string, e: FoundEmail, o: { origin: ContactEmail["origin"]; provider: string | null; method: string }): Promise<string> {
  const checked = e.status !== "unverified";
  const r = await t.one<{ id: string }>(sql`insert into contact_emails (user_id, contact_id, email, origin, provider, source_url, method, status, confidence, last_checked_at)
    values (${userId}, ${contactId}, ${e.email}, ${o.origin}, ${o.provider}, ${e.sourceUrl}, ${o.method}, ${e.status}, ${e.confidence}, ${checked ? new Date() : null})
    on conflict (contact_id, email) do update set origin = case when contact_emails.origin = 'public' then 'public' when excluded.origin = 'inferred' then contact_emails.origin else excluded.origin end,
      provider = coalesce(excluded.provider, contact_emails.provider), source_url = coalesce(contact_emails.source_url, excluded.source_url), confidence = coalesce(excluded.confidence, contact_emails.confidence),
      status = case when excluded.status = 'unverified' then contact_emails.status else excluded.status end, last_checked_at = coalesce(excluded.last_checked_at, contact_emails.last_checked_at) returning id`);
  if (checked) await t.all(sql`insert into email_verifications (user_id, contact_email_id, provider, status, detail) values (${userId}, ${r!.id}, ${o.provider ?? "none"}, ${e.status}, ${json({ during: o.method })})`);
  return r!.id;
}
const DEPARTMENT: Partial<Record<Family, string>> = { engineering: "it", ai: "it", data: "it", marketing: "marketing", sales: "sales", finance: "finance", people: "hr", operations: "operations", design: "design", product: "product" };

export interface FindResult { found: number; titles: string[]; notes: string[] }
/** Decision-makers for a role: first from what the company publishes, then from Hunter if it's connected. */
export async function findContacts(userId: string, companyId: string, o: { jobId?: string; family?: Family }): Promise<FindResult> {
  await assertNotStopped(userId);
  const { company, leaders } = await getCompany(companyId);
  const job = o.jobId ? await db.one<{ title: string; department: string | null }>(sql`select title, department from jobs where id = ${o.jobId}`) : null;
  const family = o.family ?? (job ? familyOf(job.title, job.department) : "general");
  const notes: string[] = [];
  const ids = new Set<string>();
  await transaction(async (t) => {
    for (const l of leaders) if (relevance(l.title, family))
      ids.add(await keep(t, userId, companyId, { name: l.full_name, title: l.title, department: l.department, profileUrl: l.profile_url }, family, { kind: l.source_kind, url: l.source_url, quote: l.evidence_quote }, l.confidence));
    for (const [k, f] of Object.entries(company.facts)) if (k.startsWith("inbox:")) {
      const id = await keep(t, userId, companyId, { name: `${company.name} hiring inbox`, title: "Shared hiring inbox", department: "people", profileUrl: null }, "general", { kind: "company_site", url: f.url, quote: f.value }, 0.9);
      await t.all(sql`update contacts set relevance_tier = 4 where id = ${id}`);
      await keepEmail(t, userId, id, { email: f.value, confidence: null, status: "unverified", sourceUrl: f.url }, { origin: "public", provider: null, method: "Published on the company's website" });
      ids.add(id);
    }
  });
  if (!company.last_researched_at) notes.push("This company hasn't been researched yet. Do that first to find people it names on its own site.");
  if (company.domain && isConfigured("hunter")) {
    const before = ids.size;
    await withCredit(userId, "contact_lookups", `find:${companyId}:${family}:${new Date().toISOString().slice(0, 10)}`, `Looking for contacts at ${company.name}`, ["company", companyId], async () => {
      const r = await metered({ userId, provider: "hunter", operation: "domain-search" }, async () => ({ value: await hunter.domainSearch(company.domain!, { department: DEPARTMENT[family], seniority: "senior,executive" }) }));
      await transaction(async (t) => {
        for (const p of r.people) {
          if (!relevance(p.title, family) || !p.email) continue;
          const id = await keep(t, userId, companyId, p, family, { kind: "hunter", url: p.email.sourceUrl }, Math.min(0.95, (p.email.confidence ?? 60) / 100));
          await keepEmail(t, userId, id, p.email, { origin: p.published ? "public" : "provider", provider: "hunter", method: p.published ? "Published online, found by Hunter" : "Hunter domain search" });
          ids.add(id);
        }
      });
      // Nothing useful, nothing charged.
      if (ids.size === before) throw new Empty();
    }).catch((e) => { if (e instanceof Empty) notes.push("Hunter had nobody relevant. You weren't charged a lookup."); else if (e instanceof ProviderError) notes.push(e.message); else throw e; });
  } else notes.push(company.domain ? "Hunter isn't connected, so we only used what the company publishes itself." : "We don't know this company's website, so we couldn't look further.");
  await audit("user", "contacts.search", { userId, subject: ["company", companyId], detail: { family, found: ids.size } });
  return { found: ids.size, titles: targetTitles(family), notes };
}
class Empty extends Error {}

async function assertNotOptedOut(userId: string, email: string) {
  if (await db.one(sql`select 1 from do_not_contact where email_hash = ${emailHash(email)} and (user_id is null or user_id = ${userId})`)) throw conflict("do_not_contact", "This address is on the do-not-contact list.");
}

export async function findEmailFor(userId: string, contactId: string): Promise<{ found: boolean; email?: string; notes: string[] }> {
  await assertNotStopped(userId);
  const c = await getContact(userId, contactId);
  if (c.blocked) throw conflict("do_not_contact", "This person is on the do-not-contact list.");
  if (!c.company_domain) throw badRequest("We need the company's website before we can look for an address.");
  const domain = c.company_domain, notes: string[] = [];
  const finders = ([["hunter", "Hunter", hunter.findEmail], ["apollo", "Apollo", apolloFind], ["snov", "Snov.io", snovFind]] as const).filter(([id]) => isConfigured(id));
  if (finders.length) {
    const hit = await withCredit(userId, "contact_lookups", `email:${contactId}:${new Date().toISOString().slice(0, 13)}`, `Looking up ${c.full_name}'s work email`, ["contact", contactId], async () => {
      for (const [id, name, find] of finders) {
        try {
          const e = await metered({ userId, provider: id, operation: "find-email" }, async () => ({ value: await find(domain, c.full_name) }));
          if (!e) { notes.push(`${name} had no address.`); continue; }
          await assertNotOptedOut(userId, e.email);
          await transaction((t) => keepEmail(t, userId, contactId, e, { origin: e.sourceUrl ? "public" : "provider", provider: id, method: `${name} email finder` }));
          return e.email;
        } catch (e) {
          if (e instanceof OptedOutError) {
            await transaction(async (t) => { await t.all(sql`delete from contact_emails where contact_id = ${contactId} and user_id = ${userId}`); await t.all(sql`delete from contacts where id = ${contactId} and user_id = ${userId}`); });
            throw new AppError(451, "opted_out", "This person has asked not to have their details processed, so we've removed them.");
          }
          if (!(e instanceof ProviderError)) throw e;
          notes.push(e.message);
        }
      }
      throw new Empty();
    }).catch((e) => { if (e instanceof Empty) return null; throw e; });
    if (hit) return { found: true, email: hit, notes };
  } else notes.push("No email provider is connected.");

  // Last resort: the format colleagues' published addresses share. Always labelled as a guess.
  const known = await db.all<{ name: string; email: string }>(sql`select distinct c.full_name as name, e.email from contact_emails e join contacts c on c.id = e.contact_id where e.user_id = ${userId} and c.company_id = ${c.company_id} and c.id <> ${contactId}
    and e.origin <> 'inferred' and e.status <> 'invalid' and split_part(e.email, '@', 2) = ${domain}`);
  const pattern = detectPattern(known), local = pattern && applyPattern(pattern, c.full_name);
  if (!local) { notes.push("We don't have enough known addresses at this company to work out its format."); return { found: false, notes }; }
  await transaction((t) => keepEmail(t, userId, contactId, { email: `${local}@${domain}`, confidence: 40, status: "unverified", sourceUrl: null }, { origin: "inferred", provider: null, method: `Guessed from the format of ${known.length} known addresses` }));
  notes.push("This is a guess from the company's usual format. Verify it before writing.");
  return { found: true, email: `${local}@${domain}`, notes };
}

export async function verifyContactEmail(userId: string, emailId: string): Promise<{ status: EmailStatus | "pending" }> {
  await assertNotStopped(userId);
  const e = await db.one<{ email: string }>(sql`select email from contact_emails where id = ${emailId} and user_id = ${userId}`);
  if (!e) throw notFound("That address");
  await assertNotOptedOut(userId, e.email);
  const [id, verify] = isConfigured("hunter") ? (["hunter", hunter.verifyEmail] as const) : (["snov", snovVerify] as const);
  if (!isConfigured(id)) throw notConfigured("Email verification", ["HUNTER_API_KEY"]);
  const r = await metered({ userId, provider: id, operation: "verify-email" }, async () => ({ value: await verify(e.email) }));
  if ("pending" in r) return { status: "pending" };
  await transaction(async (t) => {
    await t.all(sql`update contact_emails set status = ${r.status}, confidence = coalesce(${r.score}, confidence), last_checked_at = now() where id = ${emailId}`);
    await t.all(sql`insert into email_verifications (user_id, contact_email_id, provider, status, detail) values (${userId}, ${emailId}, ${id}, ${r.status}, ${json(r.detail)})`);
  });
  return { status: r.status };
}
/** An address the person already has, for example from a business card. */
export async function addContactByHand(userId: string, i: { companyId: string; name: string; title: string | null; email: string | null; sourceUrl: string | null }) {
  if (i.email) await assertNotOptedOut(userId, i.email);
  return transaction(async (t) => {
    const id = await keep(t, userId, i.companyId, { name: i.name, title: i.title, department: null, profileUrl: null }, familyOf(i.title ?? ""), { kind: "you", url: i.sourceUrl }, 0.7);
    if (i.email) await keepEmail(t, userId, id, { email: i.email.toLowerCase(), confidence: null, status: "unverified", sourceUrl: i.sourceUrl }, { origin: "user", provider: null, method: i.sourceUrl ? "Added by you, with a source link" : "Added by you" });
    return id;
  });
}
export const saveContacts = (userId: string, ids: string[], saved: boolean) => asUser(userId, async (t) => (await t.all(sql`update contacts set saved = ${saved} where id = any(${array(ids, "uuid")}) returning id`)).length);
export const deleteContacts = (userId: string, ids: string[]) => db.all(sql`delete from contacts where user_id = ${userId} and id = any(${array(ids, "uuid")}) returning id`).then((r) => r.length);
export async function blockContact(userId: string, id: string) {
  const c = await getContact(userId, id);
  if (!c.emails.length) throw badRequest("There's no address to block yet.");
  for (const e of c.emails) await db.all(sql`insert into do_not_contact (user_id, email_hash, reason) values (${userId}, ${emailHash(e.email)}, 'Blocked by you') on conflict (user_id, email_hash) do nothing`);
  await audit("user", "contact.blocked", { userId, subject: ["contact", id] });
}
export async function discoverCompanies(userId: string, query: string) {
  return metered({ userId, provider: "hunter", operation: "discover", costMicros: 0 }, async () => ({ value: await hunter.discover(query) }));
}
export async function findCompanyDomain(userId: string, companyId: string): Promise<string | null> {
  const c = await db.one<{ name: string }>(sql`select name from companies where id = ${companyId}`);
  if (!c) throw notFound("That company");
  return metered({ userId, provider: "hunter", operation: "domain-finder" }, async () => ({ value: await hunter.domainFinder(c.name) }));
}
/** One search across several selected companies. */
export async function findAcrossCompanies(userId: string, companyIds: string[], family: Family): Promise<FindResult> {
  await assertNotStopped(userId);
  const rows = await db.all<{ id: string; domain: string }>(sql`select id, domain from companies where id = any(${array(companyIds, "uuid")}) and domain is not null`);
  if (!rows.length) throw badRequest("None of those companies has a known website yet.");
  const people = await withCredit(userId, "contact_lookups", `multi:${[...companyIds].sort().join()}:${family}:${new Date().toISOString().slice(0, 13)}`, `Looking for contacts at ${rows.length} companies`, undefined, () =>
    metered({ userId, provider: "hunter", operation: "multi-domain-search" }, async () => ({ value: await hunter.multiDomainSearch(rows.map((r) => r.domain), DEPARTMENT[family]) })));
  let found = 0;
  await transaction(async (t) => {
    for (const p of people) {
      const co = rows.find((r) => p.email!.email.endsWith(`@${r.domain}`));
      if (!co || !p.name.includes(" ") || !relevance(p.title, family)) continue;
      const id = await keep(t, userId, co.id, p, family, { kind: "hunter", url: p.email!.sourceUrl }, 0.7);
      await keepEmail(t, userId, id, p.email!, { origin: p.published ? "public" : "provider", provider: "hunter", method: "Hunter multi-domain search" });
      found++;
    }
  });
  return { found, titles: targetTitles(family), notes: found ? [] : ["Hunter had nobody relevant at these companies."] };
}
