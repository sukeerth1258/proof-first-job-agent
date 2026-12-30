import { z } from "zod";
import { webUrl, type ClaimData, type ClaimKind } from "./profile";
import { canonicalSkill, findSkills, jobSkills } from "./skills";

const id = z.string().min(1).max(64);
const cited = z.array(z.string().max(64)).max(20);
export const TEMPLATES = ["classic", "modern", "compact"] as const;
export type Template = (typeof TEMPLATES)[number];

export const bullet = z.object({ text: z.string().max(600), claimIds: cited });
export const resumeItem = z.object({ id, claimId: z.string().max(64).nullable(), heading: z.string().max(300), subheading: z.string().max(300), meta: z.string().max(200), url: z.string().max(500).nullable(), bullets: z.array(bullet).max(20) });
export const resumeSection = z.object({ id, kind: z.enum(["experience", "project", "education", "certification", "achievement"]), title: z.string().max(80), items: z.array(resumeItem).max(30) });
export const resumeContent = z.object({
  header: z.object({ name: z.string().max(200), headline: z.string().max(200), email: z.string().max(200), phone: z.string().max(40), location: z.string().max(200), links: z.array(z.string().max(300)).max(6) }),
  summary: bullet, skills: z.array(z.object({ name: z.string().max(80), claimIds: cited })).max(60), sections: z.array(resumeSection).max(8),
});
export type ResumeContent = z.infer<typeof resumeContent>;
export type ResumeSection = z.infer<typeof resumeSection>;
export const letterContent = z.array(z.object({ text: z.string().max(3000), claimIds: cited })).min(1).max(12);
export type LetterContent = z.infer<typeof letterContent>;

export interface ClaimLike { id: string; kind: ClaimKind; title: string; description: string; data: ClaimData }
export interface PersonLike { full_name: string; headline: string | null; summary: string | null; contact_email: string | null; phone: string | null; city: string | null; country: string | null; linkedin_url: string | null; github_url: string | null; portfolio_url: string | null }

const MONTH = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(" ");
export const when = (d: string | null | undefined) => (!d ? "" : d.length > 4 ? `${MONTH[Number(d.slice(5, 7)) - 1]} ${d.slice(0, 4)}` : d);
export function dates(d: ClaimData): string {
  const end = d.current ? "Present" : when(d.end);
  return [when(d.start), end].filter(Boolean).filter((x, i, a) => a.indexOf(x) === i).join(" to ");
}
export const claimText = (c: ClaimLike) =>
  [c.title, c.data.organisation, c.data.location, c.data.degree, c.data.grade, dates(c.data), c.data.start, c.data.end, c.data.tech?.join(", "), c.description].filter(Boolean).join("\n");
export const bulletsOf = (c: ClaimLike) => c.description.split(/\n+/).map((l) => l.replace(/^[•*\-–]\s*/, "").trim()).filter(Boolean).slice(0, 8);

const SECTIONS: [ResumeSection["kind"], string, ClaimKind[]][] = [
  ["experience", "Experience", ["experience", "internship"]], ["project", "Projects", ["project"]], ["education", "Education", ["education"]],
  ["certification", "Certifications", ["certification"]], ["achievement", "Achievements", ["achievement"]],
];
export const LINK = (u: string) => u.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "");

/** One claim as a resume entry, in the person's own words. */
export const itemFor = (c: ClaimLike): ResumeSection["items"][number] => ({
  id: c.id, claimId: c.id, heading: c.title, subheading: [c.data.organisation, c.data.location].filter(Boolean).join(", "), meta: [dates(c.data), c.data.grade].filter(Boolean).join(", "), url: c.data.url ?? null, bullets: bulletsOf(c).map((text) => ({ text, claimIds: [c.id] })),
});
export const sectionFor = (kind: ClaimKind) => SECTIONS.find(([, , kinds]) => kinds.includes(kind));
/** Shared by the PDF and the paper on screen, so they look the same. Sizes are in points on A4. */
export const RESUME_LOOK: Record<Template, { name: string; size: number; pad: number; gap: number; ink: string; center: boolean; rule: boolean }> = {
  classic: { name: "Classic", size: 10.5, pad: 48, gap: 11, ink: "#1f1a1b", center: true, rule: true },
  modern: { name: "Modern", size: 10.5, pad: 46, gap: 12, ink: "#651B32", center: false, rule: false },
  compact: { name: "Compact", size: 9.5, pad: 36, gap: 8, ink: "#1f1a1b", center: false, rule: true },
};

/** Builds a resume from confirmed claims alone, in the person's own words. Uses no AI. */
export function assembleResume(p: PersonLike, country: string | null, claims: ClaimLike[], job?: { title: string; description: string }): ResumeContent {
  const want = job ? jobSkills(`${job.title}\n${job.description}`, claims.filter((c) => c.kind === "skill").map((c) => c.title)) : { required: [], preferred: [] };
  const weight = (s: string) => (want.required.includes(s) ? 2 : want.preferred.includes(s) ? 1 : 0);
  const relevance = (c: ClaimLike) => findSkills(claimText(c)).reduce((n, s) => n + weight(s), 0);
  const skills = new Map<string, string[]>();
  for (const c of claims) for (const s of c.kind === "skill" ? [c.title] : c.data.tech ?? []) skills.set(canonicalSkill(s), [...(skills.get(canonicalSkill(s)) ?? []), c.id]);
  return {
    header: { name: p.full_name, headline: p.headline ?? "", email: p.contact_email ?? "", phone: p.phone ?? "", location: [p.city, country].filter(Boolean).join(", "), links: [p.linkedin_url, p.github_url, p.portfolio_url].filter((x): x is string => !!x) },
    summary: { text: p.summary ?? "", claimIds: [] },
    skills: [...skills].map(([name, claimIds]) => ({ name, claimIds })).sort((a, b) => weight(b.name) - weight(a.name)).slice(0, 40),
    sections: SECTIONS.flatMap(([kind, title, kinds]) => {
      let list = claims.filter((c) => kinds.includes(c.kind));
      // Jobs stay in date order, because employers read them that way. Projects lead with the most relevant.
      if (kind === "project") list = [...list].sort((a, b) => relevance(b) - relevance(a)).slice(0, 5);
      const useful = (b: string) => findSkills(b).reduce((n, s) => n + weight(s), 0);
      return list.length ? [{ id: kind, kind, title, items: list.map((c) => { const i = itemFor(c); return { ...i, bullets: i.bullets.sort((a, b) => useful(b.text) - useful(a.text)) }; }) }] : [];
    }),
  };
}
export const resumeText = (r: ResumeContent) =>
  [r.header.name, r.header.headline, r.summary.text, r.skills.map((s) => s.name).join(", "), ...r.sections.flatMap((s) => [s.title, ...s.items.flatMap((i) => [i.heading, i.subheading, i.meta, ...i.bullets.map((b) => b.text)])])].filter(Boolean).join("\n");

export interface KeywordReport { present: string[]; addable: string[]; unsupported: string[]; coverage: number | null }
/** Compares a job's wording with a resume. "Addable" means a confirmed claim backs it; "unsupported" must not be added. */
export function keywords(r: ResumeContent, job: { title: string; description: string }, claims: ClaimLike[]): KeywordReport {
  const extra = claims.filter((c) => c.kind === "skill").map((c) => c.title);
  const { required, preferred } = jobSkills(`${job.title}\n${job.description}`, extra);
  const all = [...required, ...preferred], here = findSkills(resumeText(r), extra), mine = findSkills(claims.map(claimText).join("\n"), extra);
  const present = all.filter((s) => here.includes(s));
  return { present, addable: all.filter((s) => !here.includes(s) && mine.includes(s)), unsupported: all.filter((s) => !here.includes(s) && !mine.includes(s)), coverage: all.length ? Math.round((present.length / all.length) * 100) : null };
}

export const PORTFOLIO_TEMPLATES = ["folio", "ledger", "studio"] as const;
export const portfolioContent = z.object({
  name: z.string().max(200), headline: z.string().max(200), intro: z.string().max(3000),
  projects: z.array(z.object({ id, claimId: z.string().max(64), title: z.string().max(300), text: z.string().max(3000), url: webUrl.nullable(), tech: z.array(z.string().max(80)).max(30), imageId: z.uuid().nullable() })).max(20),
  experience: z.array(z.object({ claimId: z.string().max(64), title: z.string().max(300), organisation: z.string().max(200), meta: z.string().max(200), text: z.string().max(3000) })).max(20),
  skills: z.array(z.string().max(80)).max(60), certifications: z.array(z.object({ claimId: z.string().max(64), title: z.string().max(300), organisation: z.string().max(200), url: webUrl.nullable() })).max(30),
  contact: z.object({ email: z.string().max(200), showEmail: z.boolean(), links: z.array(webUrl).max(8).transform((l) => l.filter((x): x is string => !!x)) }), imageId: z.uuid().nullable(),
});
export type PortfolioContent = z.infer<typeof portfolioContent>;
export function assemblePortfolio(p: PersonLike, claims: ClaimLike[]): PortfolioContent {
  const of = (...k: ClaimKind[]) => claims.filter((c) => k.includes(c.kind));
  return {
    name: p.full_name, headline: p.headline ?? "", intro: p.summary ?? "",
    projects: of("project").slice(0, 12).map((c) => ({ id: c.id, claimId: c.id, title: c.title, text: c.description, url: c.data.url ?? null, tech: c.data.tech ?? [], imageId: null })),
    experience: of("experience", "internship").map((c) => ({ claimId: c.id, title: c.title, organisation: c.data.organisation ?? "", meta: dates(c.data), text: c.description })),
    skills: of("skill").map((c) => c.title), certifications: of("certification").map((c) => ({ claimId: c.id, title: c.title, organisation: c.data.organisation ?? "", url: c.data.url ?? null })),
    contact: { email: p.contact_email ?? "", showEmail: false, links: [p.linkedin_url, p.github_url].filter((x): x is string => !!x) }, imageId: null,
  };
}
