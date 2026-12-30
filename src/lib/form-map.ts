import type { JobQuestion } from "./jobs";
import type { PersonLike } from "./documents";

/**
 * Works out which of a person's details answers a form field. Shared by the
 * server and the Chrome extension so both fill a form the same way.
 */
export type Slot =
  | "first_name" | "last_name" | "full_name" | "preferred_name" | "email" | "phone" | "location" | "country" | "linkedin" | "github" | "portfolio" | "company" | "job_title" | "resume" | "cover_letter"
  | "notice" | "start_date" | "salary" | "sponsorship" | "authorised" | "years" | "sensitive" | "consent" | "other";
const RULES: [Slot, RegExp][] = [
  // First, so that nothing below can answer these on someone's behalf.
  ["sensitive", /\b(gender|sex\b|sexual orientation|pronouns?|race|racial|ethnic\w*|hispanic|latino|veteran|disab\w+|religio\w*|caste|marital|date of birth|\bdob\b|\bage\b|criminal|convict\w*|conviction|medical|health|pregnan\w*|transgender|lgbt\w*|nationality|aadhaar|passport|ssn|social security|demographic)\b/i],
  ["consent", /\b(i (agree|consent|acknowledge|certify|confirm|accept)|privacy (policy|notice)|terms (and|&|of)|gdpr|data processing|by (checking|submitting|selecting))\b/i],
  ["resume", /^(resume|cv|curriculum vitae)\b|\bresume\b.*\bcv\b|attach.*\b(resume|cv)\b|upload.*\b(resume|cv)\b/i],
  ["cover_letter", /cover[ _-]?letter/i],
  ["first_name", /\b(legal )?(first|given)[ _-]?name\b/i], ["last_name", /\b(legal )?(last|family)[ _-]?name\b|surname/i], ["preferred_name", /preferred[ _-](first[ _-])?name/i],
  ["linkedin", /linked[ _-]?in/i], ["github", /git[ _-]?hub/i], ["portfolio", /\b(portfolio|personal (web)?site|website)\b/i],
  ["email", /\be-?mail\b/i], ["phone", /\b(phone|mobile|contact number|whatsapp)\b/i],
  ["sponsorship", /sponsor(ship)?|\bvisa\b/i], ["authorised", /(authori[sz]ed|eligible|right|legally able|permission|permit) to work|work (authori[sz]ation|permit)/i],
  ["notice", /notice period/i], ["start_date", /(earliest|available|availability|when (can|could) you).*(start|join)|start date|joining date/i],
  ["salary", /\b(salary|compensation|ctc|remuneration|pay) (expect\w*|requirement\w*|range)|(expected|desired|target) (annual |base )?(salary|compensation|ctc|pay)/i],
  ["years", /(how many )?years (of )?(relevant |total |professional |work )*experience/i],
  ["company", /\b(current|most recent|present) (company|employer|organi[sz]ation)\b|^org$/i], ["job_title", /\b(current|most recent|present) (job )?(title|role|position)\b/i],
  ["country", /^country\b|\bcountry of residence\b|\b(which|what) country (do|are) you/i], ["location", /^(location|city|current location)\b|where (are you|do you) (currently )?(based|located|live)|city.*(state|country)/i],
  ["full_name", /^(full |legal |your )?name\*?$|\bfull (legal )?name\b/i],
];
export function slotFor(q: Pick<JobQuestion, "name" | "label" | "type">): Slot {
  const label = q.label.replace(/[*✱]/g, "").trim();
  if (q.type === "file") return /cover/i.test(`${q.name} ${label}`) ? "cover_letter" : /resume|\bcv\b/i.test(`${q.name} ${label}`) ? "resume" : "other";
  // A long question that mentions "email" isn't asking for an email address.
  const short = label.length < 60;
  for (const [slot, re] of RULES) if (re.test(label) && (short || ["sensitive", "consent", "sponsorship", "authorised", "notice", "salary", "start_date", "years", "location"].includes(slot))) return slot;
  const byName: Record<string, Slot> = { first_name: "first_name", last_name: "last_name", email: "email", phone: "phone", name: "full_name", org: "company", "urls[linkedin]": "linkedin", "urls[github]": "github", "urls[portfolio]": "portfolio" };
  return byName[q.name.toLowerCase()] ?? "other";
}

export interface Facts extends PersonLike { notice_period_days: number | null; available_from: string | null; work_authorization: string[]; salary: string | null; needsSponsorship: boolean; years: number | null; currentCompany: string | null; currentTitle: string | null; countryName: string | null; jobCountry: string | null }
const yesNo = (options: JobQuestion["options"], yes: boolean) => {
  if (!options.length) return yes ? "Yes" : "No";
  const m = options.filter((o) => (yes ? /^yes\b/i : /^no\b/i).test(o.label.trim()));
  return m.length === 1 ? m[0]!.value : null;
};
const pick = (options: JobQuestion["options"], v: string | null) => (!v ? null : !options.length ? v : options.find((o) => o.label.trim().toLowerCase() === v.toLowerCase())?.value ?? null);

/** Null means the person has to answer. Sensitive and legal questions always return null. */
export function answerFor(q: JobQuestion, f: Facts): { slot: Slot; answer: string | null } {
  const slot = slotFor(q);
  const [first = "", ...rest] = f.full_name.trim().split(/\s+/);
  const answer = ((): string | null => {
    switch (slot) {
      case "first_name": case "preferred_name": return first || null;
      case "last_name": return rest.join(" ") || null;
      case "full_name": return f.full_name || null;
      case "email": return f.contact_email;
      case "phone": return f.phone;
      case "linkedin": return f.linkedin_url;
      case "github": return f.github_url;
      case "portfolio": return f.portfolio_url;
      case "country": return pick(q.options, f.countryName);
      case "location": return pick(q.options, [f.city, f.countryName].filter(Boolean).join(", ") || null);
      case "company": return f.currentCompany;
      case "job_title": return f.currentTitle;
      case "notice": return q.options.length || f.notice_period_days === null ? null : f.notice_period_days === 0 ? "None, I can start immediately" : `${f.notice_period_days} days`;
      case "start_date": return q.options.length ? null : f.available_from;
      case "salary": return q.options.length ? null : f.salary;
      case "years": return q.options.length || f.years === null ? null : String(f.years);
      // Work rights are answered only where the person has told us, for that country.
      case "authorised": return f.jobCountry && f.work_authorization.includes(f.jobCountry) ? yesNo(q.options, true) : null;
      case "sponsorship": return f.jobCountry && f.work_authorization.includes(f.jobCountry) ? yesNo(q.options, false) : f.needsSponsorship ? yesNo(q.options, true) : null;
      default: return null;
    }
  })();
  return { slot, answer };
}
