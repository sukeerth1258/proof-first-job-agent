import type { Family } from "./roles";

export interface PrepQuestion { kind: "technical" | "behavioural" | "role" | "project" | "ask_them"; question: string; /** what a good answer covers */ hint: string; claimIds: string[] }
export interface Prep { generator: "claude" | "question_bank"; questions: PrepQuestion[]; companyNotes: { text: string; url: string | null }[]; gaps: string[] }
const BEHAVIOURAL: [string, string][] = [
  ["Tell me about a time you disagreed with a colleague. What did you do?", "The situation in a sentence, your view and theirs, how you settled it, what happened."],
  ["Describe a piece of work that went wrong.", "What you were responsible for, how you found out, what you changed afterwards."],
  ["When have you had to learn something quickly to finish a job?", "What you didn't know, how you went about it, the result."],
];
const ROLE: Record<Family, [string, string][]> = {
  engineering: [["Walk me through how you'd design a service that has to handle ten times today's traffic.", "Ask about the traffic first, find the bottleneck, then caching, queues, data partitioning, and how you'd measure it."], ["How do you track down a bug you can't reproduce?", "Logs and metrics, narrowing the change that caused it, adding instrumentation, a test that pins it."], ["How do you decide what to test?", "Risk, what breaks most often, the cost of each level of test."]],
  ai: [["How would you tell whether a model is good enough to ship?", "The decision it supports, an evaluation set, baselines, error analysis, monitoring after launch."], ["Your model does well offline and badly in production. Where do you look?", "Data differences, leakage, feature pipelines, changing inputs, the metric itself."]],
  data: [["Weekly active users dropped 10%. How would you investigate?", "Check the data first, then split by segment, platform and time, then product changes."], ["How would you design an A/B test for a pricing page?", "Hypothesis, primary measure, sample size, guardrails, how long to run it."]],
  marketing: [["How would you split a small budget across channels?", "Goal, audience, cost per result, small tests, how you'd decide to stop one."], ["Tell me about a campaign you'd run differently now.", "The aim, the measured result, what you learned."]],
  design: [["Take me through a design decision you changed after research.", "What you believed, what you saw, what changed, the effect."], ["How do you handle feedback you disagree with?", "Find the problem behind it, evidence, options."]],
  product: [["How do you choose what not to build?", "Goal, evidence, cost, what you told the people who asked."], ["Pick a product you use. What would you change first?", "Who it's for, the problem, how you'd know it worked."]],
  sales: [["Walk me through a deal from first contact to close.", "How you qualified it, who decided, objections, the number."], ["How do you prepare for a first call?", "Research, a point of view, the questions you'd ask."]],
  operations: [["Describe a process you made faster or cheaper.", "How you measured it before, what you changed, the difference."], ["Two suppliers fail in the same week. What do you do first?", "What customers feel first, stopgaps, communication, then the cause."]],
  finance: [["How do you explain a variance to someone outside finance?", "The driver, its size, whether it will continue, what to do."], ["What checks do you run before closing the month?", "Reconciliations, cut-off, unusual entries, review."]],
  people: [["How would you improve a slow hiring process?", "Where candidates wait, what you'd measure, one change at a time."], ["How do you handle a hiring manager who keeps changing the brief?", "Agree must-haves in writing, show the market, reset."]],
  general: [["Why this role?", "What the work involves, what you've done that's close to it."], ["What would you do in your first month?", "Who you'd talk to, what you'd learn, one useful thing you'd finish."]],
};
export function questionBank(family: Family, projects: { id: string; title: string; kind?: string }[], missing: string[]): PrepQuestion[] {
  return [
    ...projects.slice(0, 3).map((p) => ({ kind: "project" as const, question: `Tell me about ${p.kind === "experience" ? `your time as ${/^[aeiou]/i.test(p.title) ? "an" : "a"} ` : ""}${p.title}. What was hard about it, and what did you do yourself?`, hint: "The problem, your part, one decision and why, the result.", claimIds: [p.id] })),
    ...ROLE[family].map(([question, hint]) => ({ kind: (["engineering", "ai", "data"].includes(family) ? "technical" : "role") as PrepQuestion["kind"], question, hint, claimIds: [] })),
    ...missing.slice(0, 2).map((s) => ({ kind: "role" as const, question: `This role mentions ${s}. How would you get up to speed?`, hint: "Say plainly that you haven't used it, then what's closest and how you'd start.", claimIds: [] })),
    ...BEHAVIOURAL.map(([question, hint]) => ({ kind: "behavioural" as const, question, hint, claimIds: [] })),
    { kind: "ask_them", question: "What would you want this person to have done by the end of their first three months?", hint: "Listen for how clear the role is.", claimIds: [] },
  ];
}
