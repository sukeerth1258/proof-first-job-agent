import "server-only";
import { inferEmployment, inferLevel, inferWorkplace, type JobDraft, type JobQuestion, type Period } from "@/lib/jobs";
import { parsePlace } from "@/lib/places";
import { htmlToText, tidy } from "@/lib/text";
import { ProviderError } from "../../errors";
import { api } from "../../net/api";
import type { BoardSource } from "./types";

const enc = encodeURIComponent;

interface GhField { name: string; type: string; values: { label: string; value: string | number }[] }
interface GhJob {
  id: number; title: string; absolute_url: string; updated_at?: string; first_published?: string; application_deadline?: string | null;
  location?: { name?: string }; content?: string; departments?: { name: string }[]; offices?: { name: string; location?: string }[];
  pay_input_ranges?: { min_cents: number; max_cents: number; currency_type: string; title?: string }[];
  questions?: { label: string; required: boolean; fields: GhField[] }[];
}
const GH_TYPE: Record<string, JobQuestion["type"]> = {
  input_text: "text", textarea: "textarea", input_file: "file", multi_value_single_select: "select", multi_value_multi_select: "multiselect",
};
export function greenhouseQuestions(j: Pick<GhJob, "questions">): JobQuestion[] {
  return (j.questions ?? []).flatMap((q) => {
    // Resume and cover letter offer a file field and a text field; the file is what we attach.
    const f = q.fields.find((x) => x.type === "input_file") ?? q.fields[0];
    if (!f || f.type === "input_hidden") return [];
    return [{ name: f.name, label: tidy(q.label), required: q.required, type: GH_TYPE[f.type] ?? "text", options: (f.values ?? []).map((v) => ({ label: v.label, value: String(v.value) })) }];
  });
}
export function fromGreenhouse(j: GhJob, board: string, companyName: string): JobDraft {
  const location = j.location?.name ?? null;
  const pay = j.pay_input_ranges?.[0];
  const hourly = /hour/i.test(pay?.title ?? "");
  return {
    externalId: `${board}:${j.id}`, boardToken: board, companyName, title: tidy(j.title), description: htmlToText(j.content ?? ""),
    department: j.departments?.[0]?.name ?? null, location, ...parsePlace(location), workplace: inferWorkplace(location, j.title),
    employment: inferEmployment(j.title), level: inferLevel(j.title),
    salaryMin: pay ? pay.min_cents / 100 : null, salaryMax: pay ? pay.max_cents / 100 : null,
    salaryCurrency: pay?.currency_type ?? null, salaryPeriod: pay ? (hourly ? "hour" : "year") : null,
    url: j.absolute_url, applyUrl: j.absolute_url, questions: j.questions ? greenhouseQuestions(j) : null,
    postedAt: j.first_published ?? null, updatedAt: j.updated_at ?? null, expiresAt: j.application_deadline ?? null,
  };
}
export const greenhouse: BoardSource = {
  id: "greenhouse",
  async list(board, companyName) {
    const { data } = await api<{ jobs: GhJob[] }>("Greenhouse", `https://boards-api.greenhouse.io/v1/boards/${enc(board)}/jobs?content=true`, { timeoutMs: 45_000 });
    return data.jobs.map((j) => fromGreenhouse(j, board, companyName));
  },
  async check(board, externalId) {
    const id = externalId.split(":")[1]!;
    const { data, status } = await api<GhJob>("Greenhouse", `https://boards-api.greenhouse.io/v1/boards/${enc(board)}/jobs/${enc(id)}?questions=true`, { okStatus: [404] });
    return status === 404 ? { open: false } : { open: true, questions: greenhouseQuestions(data), description: htmlToText(data.content ?? "") };
  },
};

interface LeverPosting {
  id: string; text: string; hostedUrl: string; applyUrl: string; createdAt?: number; country?: string | null; workplaceType?: string;
  categories?: { location?: string; commitment?: string; team?: string; department?: string };
  descriptionPlain?: string; additionalPlain?: string; lists?: { text: string; content: string }[];
  salaryRange?: { min: number; max: number; currency: string; interval: string };
}
const LEVER_PERIOD: Record<string, Period> = { "per-year-salary": "year", "per-month-salary": "month", "per-hour-wage": "hour", "per-week-salary": "week", "per-day-wage": "day" };
const leverText = (p: LeverPosting) =>
  tidy([p.descriptionPlain ?? "", ...(p.lists ?? []).map((l) => `${l.text}\n${htmlToText(l.content)}`), p.additionalPlain ?? ""].join("\n\n"));
export function fromLever(p: LeverPosting, board: string, companyName: string): JobDraft {
  const place = parsePlace(p.categories?.location);
  const w = p.workplaceType?.toLowerCase().replace("-", "");
  return {
    externalId: `${board}:${p.id}`, boardToken: board, companyName, title: tidy(p.text), description: leverText(p),
    department: p.categories?.team ?? p.categories?.department ?? null, location: p.categories?.location ?? null,
    country: p.country && /^[A-Z]{2}$/.test(p.country) ? p.country : place.country, city: place.city,
    workplace: w === "remote" || w === "hybrid" || w === "onsite" ? w : inferWorkplace(p.categories?.location, p.text),
    employment: inferEmployment(p.categories?.commitment, p.text), level: inferLevel(p.text),
    salaryMin: p.salaryRange?.min ?? null, salaryMax: p.salaryRange?.max ?? null, salaryCurrency: p.salaryRange?.currency ?? null,
    salaryPeriod: p.salaryRange ? LEVER_PERIOD[p.salaryRange.interval] ?? "year" : null,
    url: p.hostedUrl, applyUrl: p.applyUrl, postedAt: p.createdAt ? new Date(p.createdAt).toISOString() : null,
  };
}
const leverStandard: JobQuestion[] = [
  { name: "resume", label: "Resume/CV", type: "file", required: true, options: [] },
  { name: "name", label: "Full name", type: "text", required: true, options: [] },
  { name: "email", label: "Email", type: "text", required: true, options: [] },
  { name: "phone", label: "Phone", type: "text", required: false, options: [] },
  { name: "org", label: "Current company", type: "text", required: false, options: [] },
  { name: "urls[LinkedIn]", label: "LinkedIn URL", type: "text", required: false, options: [] },
  { name: "urls[GitHub]", label: "GitHub URL", type: "text", required: false, options: [] },
  { name: "urls[Portfolio]", label: "Portfolio URL", type: "text", required: false, options: [] },
  { name: "comments", label: "Additional information", type: "textarea", required: false, options: [] },
];
export const lever: BoardSource = {
  id: "lever",
  async list(board, companyName) {
    const { data } = await api<LeverPosting[]>("Lever", `https://api.lever.co/v0/postings/${enc(board)}?mode=json`, { timeoutMs: 45_000 });
    if (!Array.isArray(data)) throw new ProviderError("Lever", `Lever has no board called ${board}.`, false);
    return data.map((p) => fromLever(p, board, companyName));
  },
  async check(board, externalId) {
    const { data, status } = await api<LeverPosting>("Lever", `https://api.lever.co/v0/postings/${enc(board)}/${enc(externalId.split(":")[1]!)}`, { okStatus: [404] });
    return status === 404 ? { open: false } : { open: true, questions: leverStandard, description: leverText(data) };
  },
};

interface AshbyJob {
  id: string; title: string; department?: string; team?: string; employmentType?: string; location?: string; isListed: boolean; isRemote?: boolean; workplaceType?: string;
  publishedAt?: string; jobUrl: string; applyUrl: string; descriptionPlain?: string; descriptionHtml?: string;
  address?: { postalAddress?: { addressCountry?: string; addressLocality?: string } };
  compensation?: { summaryComponents?: { compensationType: string; interval: string; currencyCode: string | null; minValue: number | null; maxValue: number | null }[] };
}
const ASHBY_PERIOD: Record<string, Period> = { "1 YEAR": "year", "1 MONTH": "month", "1 HOUR": "hour", "1 WEEK": "week", "1 DAY": "day" };
export function fromAshby(j: AshbyJob, board: string, companyName: string): JobDraft {
  const place = parsePlace([j.location, j.address?.postalAddress?.addressCountry].filter(Boolean).join(", "));
  const pay = j.compensation?.summaryComponents?.find((c) => c.compensationType === "Salary" && c.currencyCode);
  const w = j.workplaceType?.toLowerCase().replace("-", "");
  return {
    externalId: `${board}:${j.id}`, boardToken: board, companyName, title: tidy(j.title),
    description: j.descriptionHtml ? htmlToText(j.descriptionHtml) : tidy(j.descriptionPlain ?? ""),
    department: j.team ?? j.department ?? null, location: j.location ?? null, ...place, city: j.address?.postalAddress?.addressLocality ?? place.city,
    workplace: w === "remote" || w === "hybrid" || w === "onsite" ? w : j.isRemote ? "remote" : null,
    employment: inferEmployment(j.employmentType?.replace(/([a-z])([A-Z])/g, "$1 $2"), j.title), level: inferLevel(j.title),
    salaryMin: pay?.minValue ?? null, salaryMax: pay?.maxValue ?? null, salaryCurrency: pay?.currencyCode ?? null, salaryPeriod: pay ? ASHBY_PERIOD[pay.interval] ?? "year" : null,
    url: j.jobUrl, applyUrl: j.applyUrl, postedAt: j.publishedAt ?? null,
  };
}
const ashbyBoard = async (board: string) =>
  (await api<{ jobs: AshbyJob[] }>("Ashby", `https://api.ashbyhq.com/posting-api/job-board/${enc(board)}?includeCompensation=true`, { timeoutMs: 45_000 })).data.jobs;
export const ashby: BoardSource = {
  id: "ashby",
  list: async (board, companyName) => (await ashbyBoard(board)).filter((j) => j.isListed).map((j) => fromAshby(j, board, companyName)),
  async check(board, externalId) {
    const j = (await ashbyBoard(board)).find((x) => x.id === externalId.split(":")[1] && x.isListed);
    // Ashby doesn't publish its form fields; the extension reads them from the page.
    return j ? { open: true, description: fromAshby(j, board, "").description } : { open: false };
  },
};
