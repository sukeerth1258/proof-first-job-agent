import { normalise, normaliseCompany } from "./text";

export type Workplace = "remote" | "hybrid" | "onsite";
export type Employment = "full_time" | "part_time" | "contract" | "internship" | "temporary";
export type Level = "intern" | "entry" | "mid" | "senior" | "lead" | "executive";
export type Period = "year" | "month" | "week" | "day" | "hour";

export interface JobQuestion {
  name: string;
  label: string;
  type: "text" | "textarea" | "select" | "multiselect" | "boolean" | "file";
  required: boolean;
  options: { label: string; value: string }[];
}
export interface JobDraft {
  externalId: string;
  boardToken?: string;
  companyName: string;
  companyDomain?: string | null;
  title: string;
  description: string;
  department?: string | null;
  location?: string | null;
  country?: string | null;
  city?: string | null;
  workplace?: Workplace | null;
  employment?: Employment | null;
  level?: Level | null;
  salaryMin?: number | null;
  salaryMax?: number | null;
  salaryCurrency?: string | null;
  salaryPeriod?: Period | null;
  salaryEstimated?: boolean;
  tags?: string[];
  url: string;
  applyUrl: string;
  questions?: JobQuestion[] | null;
  postedAt?: string | null;
  updatedAt?: string | null;
  expiresAt?: string | null;
}

export function inferWorkplace(...texts: (string | null | undefined)[]): Workplace | null {
  const t = texts.filter(Boolean).join(" ").toLowerCase();
  if (/\bhybrid\b/.test(t)) return "hybrid";
  if (/\bremote\b|work from home|\bwfh\b/.test(t)) return "remote";
  if (/\bon-?site\b|in[- ]office/.test(t)) return "onsite";
  return null;
}
export function inferEmployment(...texts: (string | null | undefined)[]): Employment | null {
  const t = texts.filter(Boolean).join(" ").toLowerCase().replace(/[_-]/g, " ");
  if (/\bintern(ship)?s?\b|\bworking student\b|\bwerkstudent/.test(t)) return "internship";
  if (/\bpart ?time\b/.test(t)) return "part_time";
  if (/\bcontract(or)?\b|\bfreelance\b/.test(t)) return "contract";
  if (/\btemporary\b|\btemp\b|\bseasonal\b/.test(t)) return "temporary";
  if (/\bfull ?time\b|\bpermanent\b/.test(t)) return "full_time";
  return null;
}
export function inferLevel(title: string): Level | null {
  const t = title.toLowerCase();
  if (/\bintern(ship)?\b/.test(t)) return "intern";
  if (/\b(chief|c[etmof]o|vp|vice president|head of|director)\b/.test(t)) return "executive";
  if (/\b(lead|principal|staff|architect|engineering manager)\b/.test(t)) return "lead";
  if (/\b(senior|sr\.?|iii|iv)\b/.test(t)) return "senior";
  if (/\b(junior|jr\.?|graduate|entry|associate|trainee|fresher|new grad)\b/.test(t)) return "entry";
  return null;
}
/** Years asked for, from phrases like "5+ years" or "3-5 years of experience". */
export function requiredYears(description: string): number | null {
  const hits = [...description.matchAll(/(\d{1,2})\s*(?:\+|(?:-|–|to)\s*\d{1,2}\+?)?\s*(?:years|yrs)\b(?=[^.\n]{0,60}\b(?:experience|working|building|in\b|of\b))/gi)]
    .map((m) => Number(m[1])).filter((n) => n > 0 && n <= 20);
  return hits.length ? Math.max(...hits.slice(0, 3)) : null;
}
export function requiredDegree(description: string): "phd" | "master" | "bachelor" | null {
  const optional = /or equivalent|not required|preferred/i;
  for (const [level, re] of [["bachelor", /\b(bachelor'?s?|b\.?tech|b\.?e\.|bs\/ms|undergraduate degree|bsc)\b[^.\n]*/i], ["master", /\b(master'?s? degree|m\.?tech|mba|msc)\b[^.\n]*/i], ["phd", /\bph\.?d\b[^.\n]*/i]] as const) {
    const m = description.match(re);
    if (m && !optional.test(m[0])) return level;
  }
  return null;
}
export function mentionsSponsorship(description: string): boolean | null {
  if (/(not|unable to|cannot|can't|do not|don't|won't)[^.\n]{0,40}(sponsor|visa)/i.test(description)) return false;
  if (/(visa sponsorship|sponsor(s|ing)? (work )?visas?|relocation and visa|we sponsor)/i.test(description)) return true;
  return null;
}

/** Same company + same title + same place = the same vacancy, whichever source found it. */
export function dedupeKey(j: Pick<JobDraft, "companyName" | "title" | "country" | "city" | "workplace">): string {
  const title = normalise(j.title).replace(/\b(m f d|f m d|m w d|all genders|remote|hybrid)\b/g, "").replace(/\s+/g, " ").trim();
  return [normaliseCompany(j.companyName), title, normalise(j.city ?? "") || j.country || (j.workplace === "remote" ? "remote" : "")].join("|");
}
