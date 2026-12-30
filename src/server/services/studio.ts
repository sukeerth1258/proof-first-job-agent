import "server-only";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { assemblePortfolio, assembleResume, claimText, keywords, letterContent, portfolioContent, PORTFOLIO_TEMPLATES, resumeContent, resumeText, type KeywordReport, type LetterContent, type PortfolioContent, type ResumeContent, type Template } from "@/lib/documents";
import { portfolioWarnings, resumeWarnings, type Warning } from "@/lib/checks";
import { plural } from "@/lib/format";
import { checkText, describe, type SourceClaim } from "@/lib/guard";
import { countryName } from "@/lib/places";
import { slugify } from "@/lib/text";
import { ask } from "../ai/client";
import { asUser, db, type Tx } from "../db";
import { AppError, badRequest, conflict, notFound } from "../errors";
import { audit, withCredit } from "../ops";
import { array, json, sql } from "../sql";
import { getProfile, usableClaims, type UsableClaim } from "./profile";

export interface ResumeRow { id: string; job_id: string | null; title: string; template: Template; content: ResumeContent; version: number; generator: "claude" | "assembled" | "manual"; updated_at: string; job_title: string | null; company_name: string | null }
export interface LetterRow { id: string; job_id: string | null; title: string; paragraphs: LetterContent; version: number; generator: "claude" | "manual"; updated_at: string; job_title: string | null; company_name: string | null }
type JobBrief = { id: string; title: string; description: string; company_name: string; company_id: string | null };

const byId = (claims: UsableClaim[]) => new Map<string, SourceClaim>(claims.map((c) => [c.id, { id: c.id, text: claimText(c) }]));
const forPrompt = (claims: UsableClaim[]) => claims.map((c) => ({ id: c.id, kind: c.kind, text: claimText(c) }));
const NEED_CLAIMS = "Confirm some claims in your Proof Vault first. Your documents are built only from those.";
export async function jobBrief(id: string): Promise<JobBrief> {
  const j = await db.one<JobBrief>(sql`select id, title, description, company_name, company_id from jobs where id = ${id}`);
  if (!j) throw notFound("That job");
  return j;
}

/** Documents made as part of an application pack are covered by the pack's own credit. */
const paid = <T>(userId: string, included: boolean | undefined, reason: string, jobId: string, work: () => Promise<T>) =>
  included ? work() : withCredit(userId, "ai_documents", `doc:${randomUUID()}`, reason, ["job", jobId], work);

/* -------------------------------------------------------------- resumes */

const RESUME = sql`select r.id, r.job_id, r.title, r.template, r.content, r.version, r.generator, r.updated_at, j.title as job_title, j.company_name from resumes r left join jobs j on j.id = r.job_id`;
export const listResumes = (userId: string) => asUser(userId, (t) => t.all<ResumeRow>(sql`${RESUME} order by r.updated_at desc limit 100`));
export async function getResume(userId: string, id: string): Promise<ResumeRow> {
  const r = await asUser(userId, (t) => t.one<ResumeRow>(sql`${RESUME} where r.id = ${id}`));
  if (!r) throw notFound("That resume");
  return r;
}
async function insertResume(t: Tx, userId: string, r: { jobId: string | null; title: string; template: Template; content: ResumeContent; generator: ResumeRow["generator"] }) {
  const row = await t.one<{ id: string }>(sql`insert into resumes (user_id, job_id, title, template, content, generator) values (${userId}, ${r.jobId}, ${r.title.slice(0, 200)}, ${r.template}, ${json(r.content)}, ${r.generator}) returning id`);
  await t.all(sql`insert into resume_versions (user_id, resume_id, version, template, content) values (${userId}, ${row!.id}, 1, ${r.template}, ${json(r.content)})`);
  return row!.id;
}
async function material(userId: string) {
  const [{ profile }, claims] = await Promise.all([getProfile(userId), usableClaims(userId)]);
  if (!claims.length) throw new AppError(409, "no_claims", NEED_CLAIMS);
  return { profile, claims };
}
/** Resume from confirmed claims, ordered for the job, in the person's own words. */
export async function assembleFor(userId: string, jobId: string | null, template: Template = "classic"): Promise<string> {
  const { profile, claims } = await material(userId);
  const job = jobId ? await jobBrief(jobId) : null;
  const content = assembleResume(profile, countryName(profile.country), claims, job ?? undefined);
  return asUser(userId, (t) => insertResume(t, userId, { jobId, title: job ? `${job.title}, ${job.company_name}` : "Main resume", template, content, generator: "assembled" }));
}

const tailored = z.object({
  headline: z.string().describe("At most 12 words. A role description the claims support, not a job title they never held"),
  summary: z.object({ text: z.string().describe("Two or three sentences"), claim_ids: z.array(z.string()) }),
  skills: z.array(z.string()).describe("Names of skills from the claims, most relevant first"),
  items: z.array(z.object({ claim_id: z.string(), bullets: z.array(z.object({ text: z.string(), claim_ids: z.array(z.string()) })) })),
});
/** Merges Claude's wording over the assembled resume. Anything the evidence doesn't back is dropped and reported. */
export function applyTailoring(base: ResumeContent, out: z.infer<typeof tailored>, claims: ReadonlyMap<string, SourceClaim>): { content: ResumeContent; dropped: { text: string; why: string }[] } {
  const dropped: { text: string; why: string }[] = [];
  const keep = (text: string, ids: string[]) => {
    const v = checkText(text, ids, claims, "", { requireClaim: true });
    if (!v.length) return true;
    dropped.push({ text, why: describe(v[0]!) });
    return false;
  };
  const items = new Map(out.items.map((i) => [i.claim_id, i.bullets]));
  const order = new Map(out.skills.map((s, i) => [s.toLowerCase(), i]));
  const all = [...claims.keys()];
  return {
    dropped,
    content: {
      ...base,
      header: { ...base.header, headline: out.headline && !checkText(out.headline, all, claims).length ? out.headline : base.header.headline },
      summary: keep(out.summary.text, out.summary.claim_ids) ? { text: out.summary.text, claimIds: out.summary.claim_ids } : base.summary,
      skills: [...base.skills].sort((a, b) => (order.get(a.name.toLowerCase()) ?? 99) - (order.get(b.name.toLowerCase()) ?? 99)),
      sections: base.sections.map((s) => ({ ...s, items: s.items.map((i) => {
        // A bullet under one job may only describe that job.
        const good = (items.get(i.claimId ?? "") ?? []).filter((b) => b.claim_ids.includes(i.claimId!) && keep(b.text, [i.claimId!])).map((b) => ({ text: b.text, claimIds: [i.claimId!] }));
        return good.length ? { ...i, bullets: good } : i;
      }) })),
    },
  };
}
export async function tailorFor(userId: string, jobId: string, o: { template?: Template; included?: boolean } = {}): Promise<{ id: string; dropped: { text: string; why: string }[] }> {
  const { profile, claims } = await material(userId);
  const job = await jobBrief(jobId), map = byId(claims);
  const base = assembleResume(profile, countryName(profile.country), claims, job);
  const out = await paid(userId, o.included, `Resume for ${job.title}`, jobId, () => ask({
    userId, task: "resume.tailor", schema: tailored, system: "You tailor resumes. You choose, order and reword a person's confirmed claims so the relevant ones are easy to find. You never add to them.",
    trusted: { "Confirmed claims": forPrompt(claims) }, untrusted: { "Job advert": `${job.title} at ${job.company_name}\n\n${job.description.slice(0, 12_000)}` },
    instruction: `Tailor this person's resume to the advert.
For each experience, internship, project, education, certification or achievement claim worth including, write up to five bullets. Start with a verb, one line each. Every bullet cites the claim it belongs to and says only what that claim says; keep figures exactly as given.
Use the advert's word for a skill only when the claims show the same skill. Don't mention anything the advert asks for that the claims lack.`,
  }));
  const { content, dropped } = applyTailoring(base, out, map);
  const id = await asUser(userId, (t) => insertResume(t, userId, { jobId, title: `${job.title}, ${job.company_name}`, template: o.template ?? "classic", content, generator: "claude" }));
  await audit("user", "resume.tailored", { userId, subject: ["resume", id], detail: { dropped } });
  return { id, dropped };
}

export async function resumeReport(userId: string, id: string): Promise<{ warnings: Warning[]; keywords: KeywordReport | null }> {
  const [r, claims] = await Promise.all([getResume(userId, id), usableClaims(userId)]);
  return { warnings: resumeWarnings(r.content, claims), keywords: r.job_id ? keywords(r.content, await jobBrief(r.job_id), claims) : null };
}
export async function saveResume(userId: string, id: string, i: { title: string; template: Template; content: ResumeContent; version: number }): Promise<{ version: number }> {
  const content = resumeContent.parse(i.content);
  return asUser(userId, async (t) => {
    const r = await t.one<{ version: number }>(sql`update resumes set title = ${i.title}, template = ${i.template}, content = ${json(content)}, version = version + 1 where id = ${id} and version = ${i.version} returning version`);
    if (!r) throw conflict("stale", "This resume changed somewhere else. Reload to get the latest version.");
    await t.all(sql`insert into resume_versions (user_id, resume_id, version, template, content) values (${userId}, ${id}, ${r.version}, ${i.template}, ${json(content)})`);
    return r;
  });
}
export const listVersions = (userId: string, id: string) => asUser(userId, (t) => t.all<{ version: number; template: Template; created_at: string }>(sql`select version, template, created_at from resume_versions where resume_id = ${id} order by version desc limit 50`));
export async function restoreVersion(userId: string, id: string, version: number) {
  const [r, v] = await Promise.all([getResume(userId, id), asUser(userId, (t) => t.one<{ template: Template; content: ResumeContent }>(sql`select template, content from resume_versions where resume_id = ${id} and version = ${version}`))]);
  if (!v) throw notFound("That version");
  return saveResume(userId, id, { title: r.title, template: v.template, content: v.content, version: r.version });
}
export async function duplicateResume(userId: string, id: string) {
  const r = await getResume(userId, id);
  return asUser(userId, (t) => insertResume(t, userId, { jobId: r.job_id, title: `${r.title} (copy)`, template: r.template, content: r.content, generator: r.generator }));
}
export const deleteResumes = (userId: string, ids: string[]) => asUser(userId, async (t) => (await t.all(sql`delete from resumes where id = any(${array(ids, "uuid")}) returning id`)).length);

/* -------------------------------------------------------- cover letters */

const LETTER = sql`select l.id, l.job_id, l.title, l.paragraphs, l.version, l.generator, l.updated_at, j.title as job_title, j.company_name from cover_letters l left join jobs j on j.id = l.job_id`;
export const listLetters = (userId: string) => asUser(userId, (t) => t.all<LetterRow>(sql`${LETTER} order by l.updated_at desc limit 100`));
export async function getLetter(userId: string, id: string): Promise<LetterRow> {
  const r = await asUser(userId, (t) => t.one<LetterRow>(sql`${LETTER} where l.id = ${id}`));
  if (!r) throw notFound("That letter");
  return r;
}
const insertLetter = (userId: string, jobId: string, title: string, p: LetterContent, generator: "claude" | "manual") =>
  asUser(userId, async (t) => (await t.one<{ id: string }>(sql`insert into cover_letters (user_id, job_id, title, paragraphs, generator) values (${userId}, ${jobId}, ${title.slice(0, 200)}, ${json(p)}, ${generator}) returning id`))!.id);
/** A plain starting point to edit. It says only who is applying, for what, and which claims to talk about. */
export async function startLetter(userId: string, jobId: string): Promise<string> {
  const { profile, claims } = await material(userId);
  const job = await jobBrief(jobId);
  const main = claims.find((c) => c.kind === "experience") ?? claims.find((c) => c.kind === "project" || c.kind === "internship") ?? claims[0]!;
  const p: LetterContent = [
    { text: `Dear ${job.company_name} hiring team,`, claimIds: [] }, { text: `I'm applying for the ${job.title} role.`, claimIds: [] },
    { text: [main.data.organisation ? `Most relevant is my time as ${main.title} at ${main.data.organisation}.` : `Most relevant is ${main.title}.`, main.description.split("\n")[0]].filter(Boolean).join(" "), claimIds: [main.id] },
    { text: `Kind regards,\n${profile.full_name}`, claimIds: [] },
  ];
  return insertLetter(userId, jobId, `${job.title}, ${job.company_name}`, p, "manual");
}
const letterOut = z.object({ paragraphs: z.array(z.object({ text: z.string(), claim_ids: z.array(z.string()) })) });
export async function writeLetter(userId: string, jobId: string, o: { included?: boolean } = {}): Promise<{ id: string; dropped: { text: string; why: string }[] }> {
  const { profile, claims } = await material(userId);
  const job = await jobBrief(jobId), map = byId(claims);
  const co = job.company_id ? await db.one<{ description: string | null; industry: string | null }>(sql`select description, industry from companies where id = ${job.company_id}`) : null;
  const advert = `${job.title} at ${job.company_name}\n\n${job.description.slice(0, 12_000)}`, about = [co?.description, co?.industry].filter(Boolean).join("\n");
  const dropped: { text: string; why: string }[] = [];
  const body = await paid(userId, o.included, `Cover letter for ${job.title}`, jobId, async () => {
  const out = await ask({
    userId, task: "letter.write", schema: letterOut, system: "You write short, specific cover letters for one person applying to one job.",
    trusted: { Applicant: profile.full_name, "Confirmed claims": forPrompt(claims) }, untrusted: { "Job advert": advert, ...(about ? { "About the company": about } : {}) },
    instruction: "Write three or four short paragraphs, under 260 words in total, without a greeting or sign-off. Say which of the advert's needs this person meets and show it with their own work. List in claim_ids every claim a paragraph draws on. If they lack something important, don't mention it.",
  });
  const good = out.paragraphs.filter((p) => {
    const v = checkText(p.text, p.claim_ids, map, `${advert}\n${about}`);
    // The advert's own figures may be quoted, but skills must still be the applicant's.
    const skills = checkText(p.text, p.claim_ids, map).filter((x) => x.kind === "skill" && p.claim_ids.length > 0);
    const bad = [...v, ...skills][0];
    if (bad) dropped.push({ text: p.text, why: describe(bad) });
    return !bad;
  }).map((p) => ({ text: p.text, claimIds: p.claim_ids }));
  if (!good.some((p) => p.claimIds.length)) throw new AppError(422, "unsupported", "The draft said things your claims don't support, so we threw it away and returned your credit. Add more detail to your Proof Vault and try again.");
  return good;
  });
  const id = await insertLetter(userId, jobId, `${job.title}, ${job.company_name}`, [{ text: `Dear ${job.company_name} hiring team,`, claimIds: [] }, ...body, { text: `Kind regards,\n${profile.full_name}`, claimIds: [] }], "claude");
  await audit("user", "letter.written", { userId, subject: ["cover_letter", id], detail: { dropped } });
  return { id, dropped };
}
export async function saveLetter(userId: string, id: string, i: { title: string; paragraphs: LetterContent; version: number }) {
  const p = letterContent.parse(i.paragraphs);
  const r = await asUser(userId, (t) => t.one<{ version: number }>(sql`update cover_letters set title = ${i.title}, paragraphs = ${json(p)}, version = version + 1 where id = ${id} and version = ${i.version} returning version`));
  if (!r) throw conflict("stale", "This letter changed somewhere else. Reload to get the latest version.");
  return r;
}
export const deleteLetters = (userId: string, ids: string[]) => asUser(userId, async (t) => (await t.all(sql`delete from cover_letters where id = any(${array(ids, "uuid")}) returning id`)).length);

/* ------------------------------------------------------------ portfolio */

export interface PortfolioRow { id: string; slug: string; template: (typeof PORTFOLIO_TEMPLATES)[number]; content: PortfolioContent; published: boolean; published_at: string | null; updated_at: string; dirty: boolean }
const RESERVED = new Set(["admin", "api", "app", "www", "help", "support", "about", "login", "sign-in"]);
export async function getPortfolio(userId: string): Promise<PortfolioRow | null> {
  return (await asUser(userId, (t) => t.one<PortfolioRow>(sql`select id, slug, template, content, published, published_at, updated_at, (published and published_content is distinct from jsonb_build_object('template', template, 'content', content)) as dirty from portfolios`))) ?? null;
}
export async function startPortfolio(userId: string) {
  const { profile, claims } = await material(userId);
  const base = slugify(profile.full_name) || "portfolio";
  for (let i = 0; i < 6; i++) {
    const slug = i || base.length < 3 || RESERVED.has(base) ? `${base.slice(0, 32)}-${randomUUID().slice(0, 5)}` : base;
    if (await db.one(sql`select 1 from portfolios where slug = ${slug}`)) continue;
    await asUser(userId, (t) => t.all(sql`insert into portfolios (user_id, slug, content) values (${userId}, ${slug}, ${json(assemblePortfolio(profile, claims))}) on conflict (user_id) do nothing`));
    return;
  }
  throw conflict("slug_taken", "We couldn't find a free address. Try again.");
}
export async function savePortfolio(userId: string, i: { slug: string; template: PortfolioRow["template"]; content: PortfolioContent }) {
  if (RESERVED.has(i.slug)) throw badRequest("That address is reserved. Choose another.");
  const content = portfolioContent.parse(i.content);
  const ids = new Set((await usableClaims(userId)).map((c) => c.id));
  // Published pages carry only confirmed work.
  if ([...content.projects, ...content.experience, ...content.certifications].some((x) => !ids.has(x.claimId))) throw badRequest("Something here is no longer a confirmed claim. Remove it or confirm it in your Proof Vault.");
  const taken = await db.one(sql`select 1 from portfolios where slug = ${i.slug} and user_id <> ${userId}`);
  if (taken) throw conflict("slug_taken", "Someone else is using that address.");
  if (!(await asUser(userId, (t) => t.one(sql`update portfolios set slug = ${i.slug}, template = ${i.template}, content = ${json(content)} where user_id = ${userId} returning id`)))) throw notFound("Your portfolio");
}
export async function publishPortfolio(userId: string, on: boolean) {
  if (on) {
    const now = await getPortfolio(userId), wrong = now ? new Set(portfolioWarnings(now.content, await usableClaims(userId)).map((w) => w.at)).size : 0;
    if (wrong) throw badRequest(`${plural(wrong, "line")} on this page ${wrong === 1 ? "isn't" : "aren't"} backed up by your Proof Vault. Fix ${wrong === 1 ? "it" : "them"}, save, then publish.`);
  }
  const r = await asUser(userId, (t) => t.one<{ slug: string }>(on
    ? sql`update portfolios set published = true, published_at = now(), published_content = jsonb_build_object('template', template, 'content', content) where user_id = ${userId} returning slug`
    : sql`update portfolios set published = false where user_id = ${userId} returning slug`));
  if (!r) throw notFound("Your portfolio");
  await audit("user", on ? "portfolio.published" : "portfolio.unpublished", { userId, detail: { slug: r.slug } });
  return r;
}
export const publicPortfolio = (slug: string) => db.one<{ user_id: string; published_content: { template: PortfolioRow["template"]; content: PortfolioContent } }>(sql`select p.user_id, p.published_content from portfolios p join users u on u.id = p.user_id where p.slug = ${slug} and p.published and u.status = 'active'`);
export async function publicImage(slug: string, imageId: string) {
  const p = await publicPortfolio(slug);
  const c = p?.published_content.content;
  if (!c || ![c.imageId, ...c.projects.map((x) => x.imageId)].includes(imageId)) throw notFound("That image");
  const d = await db.one<{ storage_path: string; mime: string }>(sql`select storage_path, mime from documents where id = ${imageId} and user_id = ${p.user_id} and mime like 'image/%'`);
  if (!d) throw notFound("That image");
  return d;
}
export { resumeText };
