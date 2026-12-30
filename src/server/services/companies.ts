import "server-only";
import { z } from "zod";
import { quoteAppears } from "@/lib/guard";
import { familyOf } from "@/lib/roles";
import { domainOf, normaliseCompany } from "@/lib/text";
import type { Reason } from "@/lib/verification";
import { ask } from "../ai/client";
import { db, transaction } from "../db";
import { isConfigured } from "../env";
import { badRequest, notFound } from "../errors";
import { readSite } from "../providers/company/site";
import { wikidataCompany } from "../providers/company/wikidata";
import { enqueue } from "../queue";
import { array, json, sql } from "../sql";

export interface Fact { value: string; source: string; url: string; checkedAt: string }
export interface Company {
  id: string; name: string; domain: string | null; website: string | null; careers_url: string | null; description: string | null; industry: string | null; headquarters: string | null; size: string | null; founded: string | null; locations: string[];
  facts: Record<string, Fact>; verification_status: "verified" | "likely" | "unverified"; verification_reasons: Reason[]; research_status: "none" | "queued" | "running" | "done" | "partial" | "failed"; research_error: string | null; last_researched_at: string | null;
}
export interface Leader { id: string; full_name: string; title: string; department: string | null; profile_url: string | null; source_url: string; source_kind: "company_site" | "wikidata" | "provider"; evidence_quote: string | null; confidence: number; last_checked_at: string }
const COLS = sql`c.id, c.name, c.domain, c.website, c.careers_url, c.description, c.industry, c.headquarters, c.size, c.founded, c.locations, c.facts, c.verification_status, c.verification_reasons, c.research_status, c.research_error, c.last_researched_at`;

export const listCompanies = (o: { q?: string; page?: number; ids?: string[] }) => db.all<Company & { open_jobs: number; leaders: number }>(sql`select ${COLS}, count(distinct j.id)::int as open_jobs, count(distinct l.id)::int as leaders
  from companies c left join jobs j on j.company_id = c.id and j.closed_at is null and j.duplicate_of is null left join company_leadership l on l.company_id = c.id
  where ${o.q ? sql`c.name ilike ${`%${o.q.replace(/[\\%_]/g, "\\$&")}%`}` : sql`true`} ${o.ids ? sql`and c.id = any(${array(o.ids, "uuid")})` : sql``} group by c.id having ${o.ids ? sql`true` : sql`count(j.id) > 0 or c.research_status <> 'none'`} order by c.last_researched_at desc nulls last, count(j.id) desc limit 40 offset ${((o.page ?? 1) - 1) * 40}::int`);

export async function getCompany(id: string) {
  const company = await db.one<Company>(sql`select ${COLS} from companies c where c.id = ${id}`);
  if (!company) throw notFound("That company");
  const [leaders, jobs, departments] = await Promise.all([
    db.all<Leader>(sql`select id, full_name, title, department, profile_url, source_url, source_kind, evidence_quote, confidence, last_checked_at from company_leadership where company_id = ${id} order by confidence desc, full_name`),
    db.all<{ id: string; title: string; location: string | null; posted_at: string | null; verification_status: string }>(sql`select id, title, location, posted_at, verification_status from jobs where company_id = ${id} and closed_at is null and duplicate_of is null order by posted_at desc nulls last limit 30`),
    db.all<{ name: string; n: number }>(sql`select department as name, count(*)::int as n from jobs where company_id = ${id} and closed_at is null and department is not null group by 1 order by 2 desc limit 12`),
  ]);
  return { company, leaders, jobs, departments };
}
export async function addCompany(name: string, website: string): Promise<string> {
  const domain = domainOf(website);
  if (!domain) throw badRequest("Add the company's website, like example.com.");
  const same = await db.one<{ id: string }>(sql`select id from companies where domain = ${domain}`);
  if (same) return same.id;
  const r = await db.one<{ id: string }>(sql`insert into companies (name, normalized_name, domain, website) values (${name}, ${normaliseCompany(name)}, ${domain}, ${`https://${domain}`}) on conflict (domain) do update set domain = excluded.domain returning id`);
  return r!.id;
}
/** A company row we found through a job site has no domain until someone supplies it. */
export async function setCompanyDomain(id: string, website: string) {
  const domain = domainOf(website);
  if (!domain) throw badRequest("Add the company's website, like example.com.");
  if (await db.one(sql`select 1 from companies where domain = ${domain} and id <> ${id}`)) throw badRequest("Another company here already uses that website.");
  const r = await db.one(sql`update companies set domain = ${domain}, website = ${`https://${domain}`}, verification_status = 'unverified' where id = ${id} and domain is null returning id`);
  if (!r) throw badRequest("This company already has a website on record.");
}
export async function requestResearch(id: string, userId: string) {
  const c = await db.one<{ domain: string | null; fresh: boolean; research_status: string }>(sql`select domain, research_status, coalesce(last_researched_at > now() - interval '10 minutes', false) as fresh from companies where id = ${id}`);
  if (!c) throw notFound("That company");
  if (!c.domain) throw badRequest("We don't know this company's website yet. Add it and we'll start there.");
  if (c.fresh) return { queued: false };
  await db.all(sql`update companies set research_status = 'queued', research_error = null where id = ${id} and research_status <> 'running'`);
  await enqueue("research_company", { companyId: id }, { userId, key: `research:${id}`, priority: 20, maxAttempts: 2 });
  return { queued: true };
}

const leadersSchema = z.object({ people: z.array(z.object({ name: z.string(), title: z.string(), quote: z.string().describe("The passage naming this person and their role, copied exactly"), page: z.number().int() })) });

export async function researchCompany(id: string, userId: string | null, lastAttempt: boolean) {
  const c = await db.one<{ name: string; domain: string | null }>(sql`update companies set research_status = 'running' where id = ${id} returning name, domain`);
  if (!c?.domain) return;
  try {
    const now = new Date().toISOString(), problems: string[] = [];
    const [site, wiki] = await Promise.all([
      readSite(c.domain, c.name),
      wikidataCompany(c.name, c.domain).catch(() => { problems.push("Wikidata didn't respond."); return null; }),
    ]);
    if (site.blocked) problems.push("The company's website asks automated tools to stay out, so we didn't read it.");
    else if (!site.reachable) problems.push("We couldn't open the company's website.");

    const people = site.people.map((p) => ({ ...p, kind: "company_site", confidence: 0.85 }));
    if (userId && isConfigured("anthropic") && site.pages.length && people.length < 3) {
      try {
        const r = await ask({
          userId, task: "company.leaders", effort: "low", schema: leadersSchema, system: "You find a company's own current leaders and hiring staff named on its website.",
          untrusted: Object.fromEntries(site.pages.map((p, i) => [`Page ${i} (${p.url})`, p.text])),
          instruction: `List people the pages say currently hold a leadership, department-head or recruiting role at ${c.name}. Skip customers, investors, board members, authors and former staff. Copy the quote exactly.`,
        });
        for (const p of r.people) {
          const page = site.pages[p.page];
          if (page && quoteAppears(p.quote, page.text) && quoteAppears(p.name, p.quote) && quoteAppears(p.title, page.text)) people.push({ name: p.name, title: p.title, quote: p.quote, url: page.url, profileUrl: null, kind: "company_site", confidence: 0.8 });
        }
      } catch { problems.push("Claude couldn't read the team pages."); }
    }
    for (const p of wiki?.people ?? []) people.push({ name: p.name, title: p.title, quote: "", url: p.url, profileUrl: null, kind: "wikidata", confidence: 0.6 });

    const facts: Record<string, Fact> = {};
    const fact = (k: string, value: string | null | undefined, source: string, url: string) => { if (value && !facts[k]) facts[k] = { value: value.slice(0, 1000), source, url, checkedAt: now }; };
    const home = site.pages[0]?.url ?? `https://${c.domain}/`;
    fact("description", site.description, "Company website", home);
    if (wiki) {
      fact("description", wiki.description, "Wikidata", wiki.url); fact("industry", wiki.industry, "Wikidata", wiki.url); fact("headquarters", site.org.headquarters, "Company website", home); fact("headquarters", wiki.headquarters, "Wikidata", wiki.url);
      fact("founded", site.org.founded, "Company website", home); fact("founded", wiki.founded, "Wikidata", wiki.url); fact("size", wiki.employees && `${wiki.employees} employees`, "Wikidata", wiki.url);
    } else { fact("headquarters", site.org.headquarters, "Company website", home); fact("founded", site.org.founded, "Company website", home); }
    fact("careers", site.careersUrl, "Company website", home); fact("linkedin", site.linkedinUrl, "Company website", home);
    site.inboxes.forEach((i) => fact(`inbox:${i.email}`, i.email, "Company website", i.url));

    const board = await db.one<{ source: string }>(sql`select s.name as source from source_boards b join sources s on s.id = b.source_id where b.company_domain = ${c.domain} limit 1`);
    const names = normaliseCompany(c.name).split(" ")[0]!, mentions = !!names && site.pages.some((p) => p.text.toLowerCase().includes(names)) || normaliseCompany(site.title ?? "").includes(names);
    const reasons: Reason[] = [
      site.reachable ? { effect: "for", text: `${c.domain} is online.` } : { effect: "against", text: `We couldn't open ${c.domain}.` },
      ...(site.reachable && !site.blocked ? [mentions ? { effect: "for" as const, text: "The website uses the company's name." } : { effect: "against" as const, text: "We didn't find the company's name on its website." }] : []),
      ...(wiki ? [{ effect: "for" as const, text: "Wikidata lists this as the company's official website." }] : []),
      ...(board ? [{ effect: "for" as const, text: `It runs its own hiring board on ${board.source}.` }] : []),
    ];
    const independent = Number(!!wiki) + Number(!!board);
    const status = site.reachable && independent && (mentions || site.blocked) ? "verified" : site.reachable && (mentions || independent) ? "likely" : "unverified";
    const v = (k: string) => facts[k]?.value ?? null;
    await transaction(async (t) => {
      await t.all(sql`update companies set description = coalesce(${v("description")}, description), industry = coalesce(${v("industry")}, industry), headquarters = coalesce(${v("headquarters")}, headquarters), founded = coalesce(${v("founded")}, founded),
        size = coalesce(${v("size")}, size), careers_url = coalesce(${v("careers")}, careers_url), facts = facts || ${json(facts)}, verification_status = ${status}, verification_reasons = ${json(reasons)},
        research_status = ${problems.length ? "partial" : "done"}, research_error = ${problems.join(" ") || null}, last_researched_at = now() where id = ${id}`);
      if (site.reachable && !site.blocked) await t.all(sql`delete from company_leadership where company_id = ${id} and source_kind = 'company_site'`);
      if (wiki) await t.all(sql`delete from company_leadership where company_id = ${id} and source_kind = 'wikidata'`);
      for (const p of people) await t.all(sql`insert into company_leadership (company_id, full_name, title, department, profile_url, source_url, source_kind, evidence_quote, confidence)
        select ${id}, ${p.name.slice(0, 200)}, ${p.title.slice(0, 200)}, ${familyOf(p.title)}, ${p.profileUrl}, ${p.url}, ${p.kind}, ${p.quote || null}, ${p.confidence}
        where not exists (select 1 from company_leadership l where l.company_id = ${id} and lower(l.full_name) = lower(${p.name}) and l.source_kind <> ${p.kind}) on conflict (company_id, full_name, title) do nothing`);
    });
  } catch (e) {
    if (lastAttempt) await db.all(sql`update companies set research_status = 'failed', research_error = 'The research didn''t finish. Try again in a few minutes.' where id = ${id}`);
    throw e;
  }
}
