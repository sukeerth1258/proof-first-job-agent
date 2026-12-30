import { claimText, itemFor, type ClaimLike, type LetterContent, type PortfolioContent, type ResumeContent } from "./documents";
import { checkText, describe, type SourceClaim } from "./guard";
import { normalise } from "./text";

/** `at` names the spot on the page, so the editor can point to it. `stale` is a claim whose details have changed since. */
export interface Warning { where: string; text: string; why: string; at?: string; stale?: string }
const byId = (claims: ClaimLike[]) => new Map<string, SourceClaim>(claims.map((c) => [c.id, { id: c.id, text: claimText(c) }]));

/** Lines in a resume that confirmed claims don't back. Runs as you type, and again on the server before anything can be approved. */
export function resumeWarnings(r: ResumeContent, claims: ClaimLike[]): Warning[] {
  const map = byId(claims), full = new Map(claims.map((c) => [c.id, c])), out: Warning[] = [];
  const see = (at: string, where: string, text: string, ids: string[]) => { if (text.trim()) for (const v of checkText(text, ids.filter((i) => map.has(i)), map)) out.push({ at, where, text, why: describe(v) }); };
  see("headline", "Headline", r.header.headline, [...map.keys()]);
  see("summary", "Summary", r.summary.text, [...map.keys()]);
  for (const s of r.skills) if (!s.claimIds.some((i) => map.has(i))) out.push({ at: `skill:${s.name}`, where: "Skills", text: s.name, why: "it isn't in your confirmed claims" });
  for (const s of r.sections) for (const i of s.items) {
    const claim = i.claimId ? full.get(i.claimId) : undefined;
    if (!claim) { out.push({ at: `item:${i.id}`, where: s.title, text: i.heading, why: "it isn't in your confirmed claims" }); continue; }
    const now = itemFor(claim);
    for (const k of ["heading", "subheading", "meta"] as const) if (i[k].trim() && normalise(i[k]) !== normalise(now[k])) { out.push({ at: `item:${i.id}`, where: s.title, text: i[k], why: now[k] ? `your proof vault now says “${now[k]}”` : "your proof vault doesn't say this", stale: claim.id }); break; }
    i.bullets.forEach((b, k) => see(`bullet:${i.id}:${k}`, i.heading, b.text, [claim.id]));
  }
  return out;
}
export function letterWarnings(p: LetterContent, claims: ClaimLike[], context: string): Warning[] {
  const map = byId(claims);
  return p.flatMap((x, i) => checkText(x.text, [...map.keys()], map, context).map((v) => ({ at: `p:${i}`, where: `Paragraph ${i + 1}`, text: x.text.slice(0, 120), why: describe(v) })));
}
/** The same test for a public page. `at` matches the names the page uses for its editable spots. */
export function portfolioWarnings(p: PortfolioContent, claims: ClaimLike[]): Warning[] {
  const map = byId(claims), full = new Map(claims.map((c) => [c.id, c])), out: Warning[] = [];
  const see = (at: string, where: string, text: string, ids: string[]) => { if (text.trim()) for (const v of checkText(text, ids, map)) out.push({ at, where, text, why: describe(v) }); };
  see("headline", "Headline", p.headline, [...map.keys()]);
  see("intro", "Introduction", p.intro, [...map.keys()]);
  const known = new Set(claims.flatMap((c) => (c.kind === "skill" ? [c.title] : (c.data.tech ?? []))).map(normalise));
  for (const s of p.skills) if (!known.has(normalise(s))) out.push({ at: `skill:${s}`, where: "Skills", text: s, why: "it isn't in your confirmed claims" });
  const piece = (at: string, where: string, x: { claimId: string; title: string; organisation?: string; text?: string }) => {
    const claim = full.get(x.claimId);
    if (!claim) return void out.push({ at, where, text: x.title, why: "it isn't in your confirmed claims" });
    if (normalise(x.title) !== normalise(claim.title)) out.push({ at, where, text: x.title, why: `your proof vault now says “${claim.title}”`, stale: claim.id });
    else if (x.organisation && normalise(x.organisation) !== normalise(claim.data.organisation ?? "")) out.push({ at, where, text: x.organisation, why: claim.data.organisation ? `your proof vault now says “${claim.data.organisation}”` : "your proof vault doesn't say this", stale: claim.id });
    if (x.text) see(at, x.title, x.text, [claim.id]);
  };
  for (const x of p.projects) piece(`project:${x.id}`, "Projects", x);
  for (const x of p.experience) piece(`work:${x.claimId}`, "Experience", x);
  for (const x of p.certifications) piece(`certificate:${x.claimId}`, "Certifications", x);
  return out;
}
