export interface NavPage { href: string; name: string; about: string }
export interface Phase { id: "discover" | "research" | "prove" | "act" | "track"; name: string; short: string; pages: NavPage[]; also?: RegExp }
export const PHASES: Phase[] = [
  { id: "discover", name: "Discover", short: "Discover", pages: [
    { href: "/jobs", name: "Find jobs", about: "Search live vacancies and see how you match" },
    { href: "/verification", name: "Job verification", about: "What was checked, when, and what it showed" },
  ] },
  { id: "research", name: "Research", short: "Research", pages: [
    { href: "/companies", name: "Companies", about: "Who they are, from their own site and public records" },
    { href: "/contacts", name: "Hiring contacts", about: "The people who decide, and why each one matters" },
    { href: "/emails", name: "Email discovery", about: "Every address, how it was found, and whether it works" },
  ] },
  { id: "prove", name: "Prove and write", short: "Write", pages: [
    { href: "/proof", name: "Proof vault", about: "What you've done and what backs it up" },
    { href: "/resumes", name: "Resumes", about: "Built only from what you've confirmed" },
    { href: "/letters", name: "Cover letters", about: "One for each job, in your own words" },
    { href: "/portfolio", name: "Portfolio", about: "A page to send people to" },
    { href: "/generator", name: "Application packs", about: "Resume, letter and answers for the jobs you pick" },
  ] },
  { id: "act", name: "Act", short: "Act", also: /^\/applications\//, pages: [
    { href: "/approvals", name: "Approvals", about: "Nothing goes out until you say so" },
    { href: "/submit", name: "Submit", about: "Send approved applications to employers" },
    { href: "/email", name: "Email", about: "Write to hiring managers from your own Gmail" },
    { href: "/follow-ups", name: "Follow-ups", about: "When to write again, if you want to" },
  ] },
  { id: "track", name: "Track", short: "Track", pages: [
    { href: "/tracker", name: "Applications", about: "Where each one stands" },
    { href: "/interviews", name: "Interviews", about: "Dates, questions and practice" },
  ] },
];
export const YOU: NavPage[] = [
  { href: "/profile", name: "Profile and preferences", about: "Your details and what you're looking for" },
  { href: "/billing", name: "Plan and budget", about: "Credits, spending limits and payments" },
  { href: "/settings", name: "Settings", about: "Gmail, browser extension, theme and your data" },
];
export const owns = (href: string, path: string) => path === href || path.startsWith(`${href}/`);
export const phaseOf = (path: string) => PHASES.find((p) => p.also?.test(path) || p.pages.some((x) => owns(x.href, path)));
