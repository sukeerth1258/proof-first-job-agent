import { z } from "zod";

const text = (max: number) => z.string().trim().max(max);
const optional = (max: number) => text(max).transform((v) => v || null).nullable();
export const webUrl = z.string().trim().max(500).transform((v, c) => {
  if (!v) return null;
  try {
    const u = new URL(/^https?:\/\//i.test(v) ? v : `https://${v}`);
    if (!u.hostname.includes(".") || !/^https?:$/.test(u.protocol)) throw 0;
    return u.toString().replace(/\/$/, "");
  } catch {
    c.addIssue({ code: "custom", message: "That doesn't look like a web address." });
    return z.NEVER;
  }
}).nullable();
const list = (max: number) => z.array(text(80).min(1)).max(max).transform((a) => [...new Set(a)]);

export const WORKPLACES = ["remote", "hybrid", "onsite"] as const;
export const EMPLOYMENTS = ["full_time", "part_time", "contract", "internship", "temporary"] as const;
export const LEVELS = ["intern", "entry", "mid", "senior", "lead", "executive"] as const;
export const CURRENCIES = ["INR", "USD", "EUR", "GBP", "SGD", "AED", "AUD", "CAD"] as const;

export const profileInput = z.object({
  full_name: text(200).min(1, "Add your name."),
  contact_email: z.union([z.literal("").transform(() => null), z.email("That email address doesn't look right.")]).nullable(),
  phone: optional(40),
  country: z.string().regex(/^[A-Z]{2}$/).nullable(),
  city: optional(100),
  headline: optional(160),
  summary: optional(2000),
  linkedin_url: webUrl.refine((v) => !v || /(^|\.)linkedin\.com$/.test(new URL(v).hostname), "That isn't a LinkedIn address."),
  github_url: webUrl.refine((v) => !v || /^(www\.)?github\.com$/.test(new URL(v).hostname), "That isn't a GitHub address."),
  portfolio_url: webUrl,
  notice_period_days: z.number().int().min(0).max(365).nullable(),
  available_from: z.iso.date().nullable(),
  work_authorization: z.array(z.string().regex(/^[A-Z]{2}$/)).max(60),
}).partial();

export const preferencesInput = z.object({
  roles: list(15), industries: list(15), companies: list(50), countries: z.array(z.string().regex(/^[A-Z]{2}$/)).max(60), cities: list(30),
  workplace_types: z.array(z.enum(WORKPLACES)), employment_types: z.array(z.enum(EMPLOYMENTS)),
  experience_level: z.enum(LEVELS).nullable(), years_experience: z.number().min(0).max(60).nullable(),
  salary_min: z.number().int().min(0).max(1e12).nullable(), salary_currency: z.enum(CURRENCIES),
  needs_visa_sponsorship: z.boolean(), startup_friendly: z.boolean(), daily_email_limit: z.number().int().min(0).max(50),
}).partial();

export const LABELS: Record<string, string> = {
  remote: "Remote", hybrid: "Hybrid", onsite: "On-site", full_time: "Full time", part_time: "Part time", contract: "Contract", internship: "Internship", temporary: "Temporary",
  intern: "Intern", entry: "Entry level", mid: "Mid level", senior: "Senior", lead: "Lead or principal", executive: "Executive",
};

export const CLAIM_KINDS = ["education", "experience", "internship", "project", "certification", "skill", "achievement"] as const;
export type ClaimKind = (typeof CLAIM_KINDS)[number];
export const CLAIM_LABEL: Record<ClaimKind, string> = {
  education: "Education", experience: "Experience", internship: "Internships", project: "Projects", certification: "Certifications", skill: "Skills", achievement: "Achievements",
};
const month = z.string().regex(/^\d{4}(-\d{2})?$/, "Use a year, or a year and month.").nullable().optional().catch(null);
export const claimData = z.object({
  organisation: text(200).optional(), location: text(120).optional(), start: month, end: month, current: z.boolean().optional(),
  degree: text(200).optional(), grade: text(60).optional(), url: webUrl.optional(), tech: list(30).optional(),
});
export type ClaimData = z.infer<typeof claimData>;
export const claimInput = z.object({
  kind: z.enum(CLAIM_KINDS), title: text(300).min(1, "Give it a title."), description: text(6000).default(""), data: claimData.default({}),
});
export type ClaimInput = z.infer<typeof claimInput>;
