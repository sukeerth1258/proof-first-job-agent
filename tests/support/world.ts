import { vi } from "vitest";
import { db } from "@/server/db";
import { drain } from "@/server/queue";
import { addClaim } from "@/server/services/proof";
import { updateProfile } from "@/server/services/profile";
import { storeJobs } from "@/server/services/jobs";
import { sql } from "@/server/sql";

/** Test stand-ins for outside services. Passing here says nothing about the live services themselves. */
export interface Call { url: string; method: string; body: unknown; headers: Headers }
type Reply = (c: Call) => Response | Promise<Response>;
export const calls: Call[] = [];
const routes: [RegExp, Reply][] = [];
export const on = (re: RegExp, reply: Reply) => { routes.unshift([re, reply]); };
export const reset = () => { routes.length = 0; calls.length = 0; };
export function stubNetwork() {
  vi.stubGlobal("fetch", async (input: string | URL | Request, init: RequestInit = {}) => {
    const c: Call = { url: String(input instanceof Request ? input.url : input), method: init.method ?? "GET", body: init.body, headers: new Headers(init.headers) };
    calls.push(c);
    const hit = routes.find(([re]) => re.test(c.url));
    if (!hit) throw new TypeError(`Unexpected request in a test: ${c.method} ${c.url}`);
    return hit[1](c);
  });
}
export const reply = (body: unknown, status = 200) => Response.json(body, { status });

const Q = (name: string, label: string, required = true, type = "input_text", values: { label: string; value: number }[] = []) => ({ label, required, fields: [{ name, type, values }] });
export const QUESTIONS = [
  Q("first_name", "First Name"), Q("last_name", "Last Name"), Q("email", "Email"), Q("resume", "Resume/CV", true, "input_file"),
  Q("question_1", "What is your notice period?"), Q("question_2", "Gender", true, "multi_value_single_select", [{ label: "Woman", value: 1 }, { label: "Man", value: 2 }]),
];
export const boardOpen = (questions = QUESTIONS) => on(/boards-api\.greenhouse\.io/, () => reply({ id: 1, title: "x", absolute_url: "x", content: "", questions }));
export const boardClosed = () => on(/boards-api\.greenhouse\.io/, () => reply({}, 404));

let n = 0;
export async function newJob(o: Partial<{ title: string; description: string }> = {}): Promise<{ id: string; externalId: string }> {
  const externalId = `acme:${1000 + ++n}`;
  const { ids } = await storeJobs("greenhouse", [{
    externalId, boardToken: "acme", companyName: "Acme Test", companyDomain: "acme.example", title: o.title ?? `Backend Engineer ${n}`, description: o.description ?? "We need TypeScript and PostgreSQL. Kafka is a plus. ".repeat(12),
    location: "Bengaluru, India", country: "IN", city: "Bengaluru", url: `https://boards.greenhouse.io/acme/jobs/${1000 + n}`, applyUrl: `https://boards.greenhouse.io/acme/jobs/${1000 + n}`, postedAt: new Date().toISOString(),
  }], { listing: "open" });
  return { id: ids[0]!, externalId };
}
export async function person(userId: string) {
  await updateProfile(userId, { full_name: "Asha Rao", contact_email: "asha@test.example", country: "IN", city: "Bengaluru", notice_period_days: 30, work_authorization: ["IN"] });
  const exp = await addClaim(userId, { kind: "experience", title: "Backend Engineer", description: "Built an order service in TypeScript and PostgreSQL.\nCut p95 latency by 40%.", data: { organisation: "Orbit", start: "2022-01", current: true, tech: ["TypeScript", "PostgreSQL"] } });
  const skill = await addClaim(userId, { kind: "skill", title: "TypeScript", description: "", data: {} });
  return { exp, skill };
}
/** Moves the clock past undo windows, then runs the real worker loop. */
export async function work() {
  await db.all(sql`update background_jobs set run_at = now() - interval '1 second' where status = 'queued'`);
  await db.all(sql`update approvals set effective_at = now() - interval '1 second' where revoked_at is null`);
  await drain({ budgetMs: 15_000 });
}
export const credits = async (u: string, bucket: string) => (await db.one<{ used: number }>(sql`select used from credit_balance(${u}::uuid) where bucket = ${bucket}`))!.used;
