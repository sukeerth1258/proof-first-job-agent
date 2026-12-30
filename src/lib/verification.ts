import { domainOf, normaliseCompany, rootDomain } from "./text";

export type JobStatus = "verified" | "likely_genuine" | "needs_review" | "expired" | "closed" | "suspicious" | "unverified";
export interface Reason { effect: "for" | "against" | "neutral"; text: string }
export interface VerificationInput {
  now?: Date;
  source: { id: string; kind: "ats_board" | "aggregator" };
  title: string;
  description: string;
  companyName: string;
  companyDomain: string | null;
  companyVerified: boolean;
  url: string;
  applyUrl: string;
  postedAt: string | null;
  expiresAt: string | null;
  /** What happened when we last asked the original source. */
  listing: "open" | "gone" | "unreachable" | "not_checked";
  /** The same vacancy is also on the employer's own board. */
  onEmployerBoard: boolean;
  staleDays: number;
}

const RED_FLAGS: [RegExp, string][] = [
  [/(registration|processing|security|training|onboarding|application) (fee|deposit|charge)s?\b(?![^.]{0,30}(no|not|never|waive))/i, "It mentions a fee or deposit. Real employers don't charge applicants."],
  [/\b(send|transfer|pay)\b[^.\n]{0,40}\b(gift ?cards?|bitcoin|crypto|western union|upi)\b/i, "It asks for money or gift cards."],
  [/\b(whatsapp|telegram)\b[^.\n]{0,60}(\+?\d[\d\s-]{7,}|@\w+|t\.me)/i, "It moves the conversation to a private WhatsApp or Telegram number."],
  [/\b(aadhaar|pan card|bank (account|details)|social security number|passport copy)\b[^.\n]{0,60}\b(send|share|submit|provide|required to apply)\b/i, "It asks for identity or bank details up front."],
  [/\b(earn|make)\b[^.\n]{0,30}\b(per day|daily|weekly)\b[^.\n]{0,60}\b(no experience|from home)\b/i, "It promises quick earnings with no experience."],
];
const FREE_MAIL = /\b[\w.+-]+@(gmail|yahoo|hotmail|outlook|rediffmail|proton(mail)?)\.\w+\b/i;
const EMPLOYER_ATS = /(^|\.)(greenhouse\.io|lever\.co|ashbyhq\.com|myworkdayjobs\.com|smartrecruiters\.com|workable\.com|bamboohr\.com|recruitee\.com|teamtailor\.com|personio\.(de|com))$/;

export function verifyJob(i: VerificationInput): { status: JobStatus; reasons: Reason[] } {
  const now = i.now ?? new Date();
  const reasons: Reason[] = [];
  const add = (effect: Reason["effect"], text: string) => void reasons.push({ effect, text });

  const flags = RED_FLAGS.filter(([re]) => re.test(i.description)).map(([, t]) => t);
  if (FREE_MAIL.test(i.description)) flags.push("It asks you to write to a free email address instead of a company one.");
  flags.forEach((f) => add("against", f));

  if (i.listing === "gone") {
    add("against", "The original listing has been taken down.");
    return { status: "closed", reasons };
  }
  if (i.expiresAt && new Date(i.expiresAt) < now) {
    add("against", `The application deadline passed on ${new Date(i.expiresAt).toISOString().slice(0, 10)}.`);
    return { status: "expired", reasons };
  }
  const ownBoard = i.source.kind === "ats_board";
  if (flags.length >= 2 || (flags.length === 1 && !ownBoard)) return { status: "suspicious", reasons };

  const applyHost = domainOf(i.applyUrl);
  const onCompanyDomain = !!applyHost && !!i.companyDomain && rootDomain(applyHost) === rootDomain(i.companyDomain);
  const onAts = !!applyHost && EMPLOYER_ATS.test(applyHost);

  if (ownBoard) add("for", `It came straight from ${i.companyName}'s own hiring board.`);
  else if (i.onEmployerBoard) add("for", "The same vacancy is on the employer's own hiring board.");
  else if (onCompanyDomain) add("for", "Applications go to the company's own website.");
  else if (onAts) add("for", "Applications go to a hiring system that employers use.");
  else add("neutral", "We only found it on a job site, not on the employer's own pages.");

  if (i.listing === "open") add("for", "The original listing was open when we last checked.");
  else if (i.listing === "unreachable") add("against", "We couldn't reach the original listing to confirm it's still open.");
  else add("neutral", "We haven't re-checked the original listing yet.");

  if (i.companyVerified && i.companyDomain) add("for", `The company's website, ${i.companyDomain}, is confirmed.`);
  else if (i.companyDomain) add("neutral", `The company lists ${i.companyDomain} as its website; we haven't confirmed it independently.`);
  else add("against", "We don't know the company's official website.");

  let stale = false;
  if (i.postedAt) {
    const days = Math.floor((now.getTime() - new Date(i.postedAt).getTime()) / 86_400_000);
    if (days > i.staleDays) {
      stale = true;
      add(ownBoard ? "neutral" : "against", `It was posted ${days} days ago, so it may no longer be actively hiring.`);
    } else add("for", days <= 0 ? "It was posted today." : `It was posted ${days} day${days === 1 ? "" : "s"} ago.`);
  } else add("neutral", "The source doesn't say when it was posted.");

  if (i.description.length < 200) add("against", "The description is very short.");
  if (!normaliseCompany(i.companyName)) {
    add("against", "The employer isn't named.");
    return { status: "needs_review", reasons };
  }

  let status: JobStatus;
  const employerHosted = ownBoard || i.onEmployerBoard;
  if (flags.length) status = "needs_review";
  else if (employerHosted && i.listing === "open" && i.companyDomain) status = "verified";
  else if (employerHosted || ((onCompanyDomain || onAts) && i.listing === "open")) status = i.listing === "unreachable" ? "needs_review" : "likely_genuine";
  else if (stale || i.listing === "unreachable" || i.description.length < 200) status = "needs_review";
  else if (i.listing === "open" && i.companyVerified) status = "likely_genuine";
  else status = "unverified";
  return { status, reasons };
}
