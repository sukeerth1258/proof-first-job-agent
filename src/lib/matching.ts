import { requiredDegree, requiredYears, inferLevel, mentionsSponsorship, type Employment, type Level, type Period, type Workplace } from "./jobs";
import { countryName } from "./places";
import { canonicalSkill, jobSkills } from "./skills";

export interface MatchProfile {
  /** Confirmed claims only. */
  skills: { name: string; claimIds: string[] }[];
  years: number | null;
  degree: "phd" | "master" | "bachelor" | "other" | null;
  country: string | null;
  countries: string[];
  cities: string[];
  workplaces: string[];
  employments: string[];
  salaryMin: number | null;
  salaryCurrency: string;
  needsSponsorship: boolean;
}
export interface MatchJob {
  title: string; description: string; country: string | null; city: string | null; workplace: Workplace | null;
  employment: Employment | null; level: Level | null; salaryMin: number | null; salaryMax: number | null; salaryCurrency: string | null; salaryPeriod: Period | null;
}
export type PartKey = "skills" | "experience" | "location" | "education" | "salary";
export interface MatchPart { key: PartKey; label: string; weight: number; /** null = not enough information, left out of the score */ score: number | null; explain: string }
export interface Match {
  score: number | null;
  parts: MatchPart[];
  matched: { name: string; required: boolean; claimIds: string[] }[];
  missing: { name: string; required: boolean }[];
  suggestions: string[];
  recommendation: "strong" | "possible" | "stretch" | "unknown";
}

export const WEIGHTS: Record<PartKey, number> = { skills: 50, experience: 20, location: 15, education: 8, salary: 7 };
const LEVEL_YEARS: Record<Level, number> = { intern: 0, entry: 0, mid: 2, senior: 5, lead: 8, executive: 12 };
const PER_YEAR: Record<Period, number> = { year: 1, month: 12, week: 52, day: 260, hour: 2080 };
const RANK = { other: 0, bachelor: 1, master: 2, phd: 3 } as const;
const pct = (n: number) => Math.round(Math.max(0, Math.min(1, n)) * 100);
const list = (a: string[]) => (a.length < 2 ? a.join("") : `${a.slice(0, -1).join(", ")} and ${a.at(-1)}`);

export function matchJob(p: MatchProfile, j: MatchJob): Match {
  const mine = new Map(p.skills.map((s) => [canonicalSkill(s.name).toLowerCase(), s]));
  const want = jobSkills(`${j.title}\n${j.description}`, p.skills.map((s) => s.name));
  const matched: Match["matched"] = [], missing: Match["missing"] = [];
  for (const [names, required] of [[want.required, true], [want.preferred, false]] as const)
    for (const name of names) {
      const hit = mine.get(name.toLowerCase());
      if (hit) matched.push({ name, required, claimIds: hit.claimIds });
      else missing.push({ name, required });
    }
  // A required skill counts three times as much as a preferred one.
  const weigh = (a: { required: boolean }[]) => a.reduce((n, s) => n + (s.required ? 3 : 1), 0);
  const total = weigh(matched) + weigh(missing);
  const parts: MatchPart[] = [];
  const add = (key: PartKey, label: string, score: number | null, explain: string) => parts.push({ key, label, weight: WEIGHTS[key], score, explain });

  if (!p.skills.length) add("skills", "Skills", null, "Add and confirm skills in your Proof Vault to compare them.");
  else if (!total) add("skills", "Skills", null, "The description doesn't name skills we recognise.");
  else add("skills", "Skills", pct(weigh(matched) / total), `You have ${matched.length} of the ${matched.length + missing.length} skills it names. Required skills count three times as much as preferred ones.`);

  const asked = requiredYears(j.description);
  const level = j.level ?? inferLevel(j.title);
  const need = asked ?? (level ? LEVEL_YEARS[level] : null);
  if (need === null) add("experience", "Experience", null, "The description doesn't say how much experience it needs.");
  else if (p.years === null) add("experience", "Experience", null, "Add your years of experience to compare.");
  else {
    const over = level === "intern" || level === "entry" ? Math.max(0, p.years - 4) : 0;
    add("experience", "Experience", pct(need === 0 ? 1 - over * 0.1 : p.years / need),
      `${asked !== null ? `It asks for ${asked}+ years` : `A ${level} title usually means ${need}+ years`}. You have ${p.years}.`);
  }

  const wants = new Set([...p.countries, ...(p.countries.length ? [] : p.country ? [p.country] : [])]);
  if (!wants.size && !p.workplaces.length) add("location", "Location", null, "Add preferred countries or work styles to compare.");
  else {
    const place = countryName(j.country);
    const styleOk = !p.workplaces.length || !j.workplace || p.workplaces.includes(j.workplace);
    const sponsor = mentionsSponsorship(j.description);
    let s: number | null, why: string;
    if (j.country && wants.has(j.country)) { s = 1; why = `It's in ${place}, which you prefer.`; }
    else if (!j.country && j.workplace === "remote") { s = 0.9; why = "It's remote with no country named. Check the listing for restrictions."; }
    else if (!j.country) { s = null; why = "The listing doesn't give a clear location."; }
    else if (!wants.size) { s = 0.7; why = `It's in ${place}. You haven't set preferred countries.`; }
    else { s = j.workplace === "remote" ? 0.35 : 0.1; why = `It's in ${place}, which isn't on your list.`; }
    if (s !== null && !styleOk) { s *= 0.5; why += ` It's ${j.workplace}, which you didn't choose.`; }
    if (s !== null && j.country && j.country !== p.country && p.needsSponsorship) {
      if (sponsor === false) { s = 0; why += " It says it can't sponsor a visa, and you need one."; }
      else if (sponsor === true) why += " It mentions visa sponsorship.";
      else why += " It doesn't mention visa sponsorship, and you need it.";
    }
    add("location", "Location", s === null ? null : pct(s), why);
  }

  const degree = requiredDegree(j.description);
  if (!degree) add("education", "Education", null, "No firm degree requirement found.");
  else if (!p.degree) add("education", "Education", null, "Add your education to compare it.");
  else add("education", "Education", RANK[p.degree] >= RANK[degree] ? 100 : 40, `It asks for a ${degree === "phd" ? "PhD" : `${degree}'s degree`}. ${RANK[p.degree] >= RANK[degree] ? "You meet that." : "Yours is below that."}`);

  const top = j.salaryMax ?? j.salaryMin;
  if (!top || !j.salaryPeriod) add("salary", "Salary", null, "The listing doesn't give a salary.");
  else if (!p.salaryMin) add("salary", "Salary", null, "Add your expected salary to compare.");
  else if (j.salaryCurrency !== p.salaryCurrency) add("salary", "Salary", null, `It pays in ${j.salaryCurrency}; you set your expectation in ${p.salaryCurrency}. We don't convert between them.`);
  else {
    const annual = top * PER_YEAR[j.salaryPeriod];
    add("salary", "Salary", pct(annual / p.salaryMin), annual >= p.salaryMin ? "The top of its range meets your expectation." : "The top of its range is below your expectation.");
  }

  // Skills are the core of the comparison. Without them there is no honest overall number.
  const known = parts.filter((x) => x.score !== null);
  const weight = known.reduce((n, x) => n + x.weight, 0);
  const score = parts[0]!.score === null ? null : Math.round(known.reduce((n, x) => n + x.score! * x.weight, 0) / weight);

  const gaps = missing.filter((m) => m.required).map((m) => m.name).slice(0, 4);
  const suggestions: string[] = [];
  if (gaps.length) suggestions.push(`If you've used ${list(gaps)}, add it to your Proof Vault with evidence. If not, leave it out and address it in your cover letter.`);
  for (const x of parts) if (x.score === null && /^Add/.test(x.explain)) suggestions.push(x.explain);
  if (matched.length) suggestions.push(`Lead with ${list(matched.filter((m) => m.required).concat(matched).map((m) => m.name).filter((n, k, a) => a.indexOf(n) === k).slice(0, 3))}.`);
  return { score, parts, matched, missing, suggestions, recommendation: score === null ? "unknown" : score >= 70 ? "strong" : score >= 45 ? "possible" : "stretch" };
}
