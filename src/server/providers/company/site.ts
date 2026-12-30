import { parsePlace } from "@/lib/places";
import "server-only";
import { decodeEntities, htmlToText, rootDomain, tidy } from "@/lib/text";
import { robotsAllows, safeFetch } from "../../net/safe-fetch";

export interface SitePerson { name: string; title: string; quote: string; url: string; profileUrl: string | null }
export interface SiteFacts {
  reachable: boolean; blocked: boolean; title: string | null; description: string | null; careersUrl: string | null; linkedinUrl: string | null; people: SitePerson[];
  inboxes: { email: string; url: string }[]; pages: { url: string; text: string }[]; org: { founded?: string; headquarters?: string; employees?: string };
}
const attr = (tag: string, name: string) => { const m = tag.match(new RegExp(`\\b${name}\\s*=\\s*("([^"]*)"|'([^']*)')`, "i")); return m ? decodeEntities(m[2] ?? m[3] ?? "") : null; };
const NAME = /^(?:Dr\.? |Prof\.? )?[\p{Lu}][\p{L}'’.-]*(?: [\p{Lu}][\p{L}'’.-]*){1,3}$/u;
const TITLE = /\b(chief|c[etmofpri]o|founder|co-?founder|president|vp|svp|evp|vice president|head|director|manager|lead|recruiter|recruiting|talent acquisition|people partner)\b/i;
const NOT_NAME = /\b(team|about|our|leadership|products?|solutions?|company|careers|privacy|policy|contact|terms|read|learn|sign|get|join|more|platform|support|engineering|marketing|sales|design|chief|c[etmofpri]o|officer|head|director|manager|president|founder|vice|the|and|of|for|partners?|academy|program|added|resellers?|become|customers?|community|request|demo|board|management|directors)\b/i;
const GLUED = /^([\p{Lu}][\p{L}'’.-]+(?: [\p{Lu}][\p{L}'’.-]+){1,2}?) ((?:Co-?founder|Founder|C[ETMOFPRI]O|Chief|S?VP|EVP|Vice President|Head|Director|President)\b.{0,80})$/u;
// "Managing Director, Private Equity, La Caisse" is how board members and investors are listed.
const INVESTOR = /^(?:(?:managing|general|operating|venture) )?(?:partner|director)\b.*,/i;
// "Director, Engineering" and "Managing Director, India" are staff: what follows is one department or place, not another firm.
const AREA = /^(?:(?:and|&|of|global|product|engineering|software|platform|infrastructure|technology|it|data|analytics|research|security|quality|design|brand|creative|content|marketing|growth|communications|sales|business|development|partnerships|revenue|customer|success|experience|support|operations|finance|legal|compliance|people|human|resources|hr|talent|acquisition|recruiting|recruitment|supply|chain|manufacturing|strategy)(?:\s+|$))+$/i;
const isInvestor = (t: string) => {
  if (!INVESTOR.test(t)) return false;
  const [role, area, ...rest] = t.split(",").map((x) => x.trim());
  return rest.length > 0 || !/^(?:managing )?director$/i.test(role!) || !(AREA.test(area!) || !!parsePlace(area).country);
};
// Company pages also quote customers and name investors. Nobody in those sections works there.
const OUTSIDERS = /\b(customers?|clients?|testimonials?|trusted by|loved by|what (?:people|teams|users|they|others)\b.*\bsay|case stud(?:y|ies)|investors?|backed by|advis[eo]rs|in the news|press)\b/i;
const INSIDERS = /^(?:•\s*)?(?:(?:our|the|meet(?: the| our)?|executive|senior|company)\s+)*(?:leadership|management|executives?|founders|people|team)(?:\s+(?:team|staff))?$/i;
// Shared hiring inboxes only. Named people's addresses are never harvested from pages.
const INBOX = /\b(careers?|jobs?|hr|recruit(?:ing|ment)?|talent|hiring|people|joinus|join)@([a-z0-9.-]+\.[a-z]{2,})\b/gi;

interface LdNode { "@type"?: string | string[]; name?: string; jobTitle?: string; founder?: LdNode | LdNode[]; employee?: LdNode | LdNode[]; foundingDate?: string; address?: { addressLocality?: string; addressCountry?: string | { name?: string } }; numberOfEmployees?: { value?: number | string }; "@graph"?: LdNode[]; sameAs?: string | string[] }
const many = <T>(x: T | T[] | undefined): T[] => (x === undefined ? [] : Array.isArray(x) ? x : [x]);

export function readPeople(html: string, url: string, company = ""): SitePerson[] {
  const out: SitePerson[] = [];
  const raw = htmlToText(html).split("\n").map((l) => l.trim()).filter(Boolean), lines = raw.map((l) => l.replace(/^•\s*/, ""));
  // Holds for the length of a section, not the rest of the page. Menu links ("Investor relations") don't start one.
  let outsideUntil = -1;
  lines.forEach((line, i) => {
    if (line.length < 80) { if (INSIDERS.test(line)) outsideUntil = -1; else if (!raw[i]!.startsWith("•") && OUTSIDERS.test(line) && line.split(" ").length > 1 && !TITLE.test(line)) outsideUntil = i + 30; }
    if (i <= outsideUntil) return;
    const next = lines[i + 1] ?? "", glued = line.match(GLUED), inline = line.match(/^(.{4,40}?)\s*(?:,|–|—|\|| - )\s*(.{2,80})$/);
    const pairs: [string, string, string][] = [[line, next, `${line}\n${next}`]];
    if (glued) pairs.unshift([glued[1]!, glued[2]!, line]);
    if (inline) pairs.push([inline[1]!, inline[2]!, line]);
    const hit = pairs.find(([n, t]) => {
      const elsewhere = t.match(/(?:\bat|@)\s+(\p{Lu}.*)$/u)?.[1];
      return NAME.test(n) && !NOT_NAME.test(n) && t.length <= 90 && TITLE.test(t) && !isInvestor(t) && !/[.!?]$/.test(t) && !NAME.test(t) && (!elsewhere || (!!company && elsewhere.toLowerCase().startsWith(company.toLowerCase())));
    });
    if (hit) out.push({ name: hit[0], title: hit[1], quote: hit[2], url, profileUrl: null });
  });
  return out;
}

export async function readSite(domain: string, company = ""): Promise<SiteFacts> {
  const f: SiteFacts = { reachable: false, blocked: false, title: null, description: null, careersUrl: null, linkedinUrl: null, people: [], inboxes: [], pages: [], org: {} };
  let home;
  try { home = await safeFetch(`https://${domain}/`); } catch { return f; }
  if (home.status >= 400) return { ...f, blocked: home.status === 403 || home.status === 429 };
  const origin = new URL(home.url).origin;
  const robots = await safeFetch(`${origin}/robots.txt`, { accept: "text/plain", maxBytes: 200_000 }).catch(() => null);
  const allowed = (u: string) => !robots || robots.status >= 400 || robotsAllows(robots.text, new URL(u).pathname);
  f.reachable = true;
  if (!allowed(home.url)) return { ...f, blocked: true };
  f.title = tidy(decodeEntities(home.text.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? "")) || null;
  for (const m of home.text.matchAll(/<meta\b[^>]*>/gi)) {
    const key = (attr(m[0], "name") ?? attr(m[0], "property"))?.toLowerCase();
    if ((key === "description" || key === "og:description") && !f.description) f.description = tidy(attr(m[0], "content") ?? "") || null;
  }
  const links = [...home.text.matchAll(/<a\b[^>]*>[\s\S]{0,300}?<\/a>/gi)].flatMap((m) => {
    try { return [{ url: new URL(attr(m[0], "href") ?? "", home.url), text: htmlToText(m[0]).toLowerCase() }]; } catch { return []; }
  });
  f.linkedinUrl = links.find((l) => /(^|\.)linkedin\.com$/.test(l.url.hostname) && l.url.pathname.startsWith("/company/"))?.url.toString() ?? null;
  const own = links.filter((l) => /^https?:$/.test(l.url.protocol) && rootDomain(l.url.hostname) === rootDomain(domain));
  f.careersUrl = (own.find((l) => /career|\bjobs?\b|join[- ]us|work with us/.test(`${l.url.pathname} ${l.text}`)) ?? links.find((l) => /(greenhouse\.io|lever\.co|ashbyhq\.com)$/.test(l.url.hostname)))?.url.toString() ?? null;
  const score = (l: (typeof own)[number]) => { const s = `${l.url.pathname.replace(/[-/_]/g, " ")} | ${l.text}`.toLowerCase(); return /\b(leadership|management team|executive team|founders|e group)\b/.test(s) ? 4 : /\b(our|the|meet the) team\b|company team|\| *team\b/.test(s) ? 3 : /\babout\b|\| *company\b/.test(s) ? 2 : /\bcareers?\b|\bjobs\b/.test(s) ? 1 : 0; };
  const next = [...new Map(own.filter((l) => score(l)).sort((a, b) => score(b) - score(a)).map((l) => { l.url.hash = ""; l.url.search = ""; return [l.url.toString(), l]; })).keys()].filter((u) => u !== home.url && allowed(u)).slice(0, 4);
  const fetched = [home, ...(await Promise.all(next.map((u) => safeFetch(u).catch(() => null))))].filter((p): p is NonNullable<typeof p> => !!p && p.status < 400);
  const pages = [...new Map(fetched.map((p) => [p.url.replace(/\/$/, ""), p])).values()];
  for (const p of pages) {
    f.pages.push({ url: p.url, text: htmlToText(p.text).slice(0, 15_000) });
    for (const m of p.text.matchAll(/<script\b[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) {
      try {
        const root = JSON.parse(m[1]!) as LdNode | LdNode[];
        for (const n of many(root).flatMap((x) => [x, ...many(x["@graph"])])) {
          if (!many(n["@type"]).some((t) => /Organization|Corporation/.test(t))) continue;
          if (n.foundingDate) f.org.founded ??= String(n.foundingDate).slice(0, 4);
          const c = n.address?.addressCountry;
          if (n.address?.addressLocality) f.org.headquarters ??= [n.address.addressLocality, typeof c === "string" ? c : c?.name].filter(Boolean).join(", ");
          for (const [who, title] of [...many(n.founder).map((x) => [x, "Founder"] as const), ...many(n.employee).map((x) => [x, x.jobTitle ?? ""] as const)])
            if (who?.name && title && NAME.test(who.name)) f.people.push({ name: who.name, title: who.jobTitle ?? title, quote: `${who.name}, ${who.jobTitle ?? title}`, url: p.url, profileUrl: many(who.sameAs)[0] ?? null });
        }
      } catch { /* Malformed structured data is common; skip it. */ }
    }
    // Names in ordinary prose are often customers or authors, so only read them on pages about the company's people.
    if (/leadership|management|team|people|founders|about|company|executive/i.test(new URL(p.url).pathname)) f.people.push(...readPeople(p.text, p.url, company));
    for (const m of decodeEntities(p.text).matchAll(INBOX)) if (rootDomain(m[2]!.toLowerCase()) === rootDomain(domain)) f.inboxes.push({ email: m[0].toLowerCase(), url: p.url });
  }
  f.people = [...new Map(f.people.map((p) => [p.name.toLowerCase(), p])).values()].slice(0, 40);
  f.inboxes = [...new Map(f.inboxes.map((i) => [i.email, i])).values()].slice(0, 5);
  return f;
}
