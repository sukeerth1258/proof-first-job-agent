/**
 * Loaded before the test site starts, and only by tests/support/site.mjs. It answers
 * every call the site makes to an outside service with made-up data, and refuses any
 * it doesn't know, so a test can never reach a real one. Passing against these says
 * nothing about the live services themselves.
 */
import { appendFileSync, mkdirSync } from "node:fs";
import http from "node:http";
import https from "node:https";
import path from "node:path";
import { PassThrough } from "node:stream";
import { OUTBOX } from "./site-env.mjs";

if (!process.env.TEST_SITE) throw new Error("tests/support/outside.mjs is only for the test site.");
const json = (body, status = 200) => Response.json(body, { status }), HERE = ["localhost", "127.0.0.1", "[::1]"];
const id = (prefix) => `${prefix}_test${Math.random().toString(36).slice(2, 12)}`;

/* ---------------------------------------------------------------- vacancies */

const ADVERT = "<p>You'll build and run the services our customers use every day.</p><ul><li>Three or more years building backend services</li><li>TypeScript and PostgreSQL</li><li>Docker and AWS</li><li>Kafka is a plus</li></ul><p>You get 25 days of leave plus public holidays, and a yearly learning budget. We interview in two rounds and tell everyone how they did.</p>";
const BOARDS = {
  "sample-lanternfish": [[9001, "Backend Engineer, Payments", "Pune, India"], [9011, "Engineering Intern", "Pune, India"], [9101, "Backend Engineer, Search", "Remote, India"]],
  "sample-quillmark": [[9002, "Platform Engineer", "London, United Kingdom"], [9012, "Growth Marketing Lead", "London, United Kingdom"], [9102, "Backend Engineer, Editor", "London, United Kingdom"]],
  "sample-tessera": [[9003, "Software Engineer, Data", "Bengaluru, India"]], "sample-harbour": [[9004, "Senior Backend Engineer", "Remote, India"]], "sample-marigold": [[9005, "API Engineer", "Hyderabad, India"]], "sample-northlight": [[9007, "Backend Developer", "Remote, Germany"]],
};
const field = (name, label, type = "input_text", required = true, values = []) => ({ label, required, fields: [{ name, type, values }] });
const QUESTIONS = [field("first_name", "First name"), field("last_name", "Last name"), field("email", "Email"), field("phone", "Phone", "input_text", false), field("resume", "Resume", "input_file"), field("question_1", "What is your notice period?"), field("question_2", "Why do you want to work with us?", "textarea", false),
  field("question_3", "Are you allowed to work in India?", "multi_value_single_select", true, [{ label: "Yes", value: 1 }, { label: "No", value: 0 }]), field("gender", "Gender", "multi_value_single_select", false, [{ label: "Woman", value: 11 }, { label: "Man", value: 12 }, { label: "I'd rather not say", value: 13 }])];
const vacancy = (board, [n, title, place]) => ({ id: n, title, absolute_url: `https://careers.${board.slice(7)}.example/jobs/${n}`, first_published: new Date(Date.now() - 3 * 86_400_000).toISOString(), updated_at: new Date().toISOString(), location: { name: place }, content: ADVERT, departments: [{ name: "Engineering" }], pay_input_ranges: [{ min_cents: 180_000_000, max_cents: 260_000_000, currency_type: "INR", title: "Yearly" }], questions: QUESTIONS });
function greenhouse(url) {
  const [, , , board, , n] = url.pathname.split("/"), list = BOARDS[board];
  if (!list) return json({ error: "Not found" }, 404);
  if (!n) return json({ jobs: list.map((j) => ({ ...vacancy(board, j), questions: undefined })) });
  const hit = list.find((j) => String(j[0]) === n);
  return hit ? json(vacancy(board, hit)) : json({ error: "Not found" }, 404);
}
const remotive = () => json({ jobs: [{ id: 9201, url: "https://careers.copperline.example/jobs/9201", title: "Backend Developer, Metering", company_name: "Copperline (sample)", category: "Software Development", tags: ["typescript", "postgresql"], job_type: "full_time", publication_date: new Date(Date.now() - 2 * 86_400_000).toISOString().slice(0, 19), candidate_required_location: "Worldwide", salary: "", description: ADVERT }] });

/* ------------------------------------------------------------------ people */

const TEAMS = {
  lanternfish: [["Ines Example", "Chief Technology Officer"], ["Ravi Placeholder", "Engineering Manager"], ["Mina Sampleton", "Head of People"]], quillmark: [["Owen Invented", "Head of Engineering"], ["Tara Fictional", "Technical Recruiter"]],
  tessera: [["Sol Pretend", "Engineering Lead"]], harbour: [["Wen Madeup", "VP Engineering"]], marigold: [["Ada Imaginary", "Chief Technology Officer"]], northlight: [["Kit Notreal", "Founder"]], copperline: [["Joss Nowhere", "Chief Executive Officer"]],
};
const known = (domain) => TEAMS[domain?.replace(/\.example$/, "")], status = (email) => (/^wen/.test(email) ? "invalid" : /^owen/.test(email) ? "accept_all" : /^sol/.test(email) ? "unknown" : "valid");
async function hunter(url, req) {
  const what = url.pathname.split("/")[2], q = url.searchParams, body = req.method === "POST" ? await req.json() : {};
  const entry = (domain) => ([name, title]) => { const [first, last] = name.split(" "), value = `${first.toLowerCase()}@${domain}`; return { value, type: "personal", confidence: 93, first_name: first, last_name: last, position: title, department: null, linkedin: null, sources: [], verification: { status: status(value), date: null } }; };
  if (what === "account") return json({ data: {} });
  if (what === "domain-search") return json({ data: { pattern: "{first}", accept_all: false, emails: (known(q.get("domain")) ?? []).map(entry(q.get("domain"))) } });
  if (what === "email-finder") { const e = `${q.get("full_name").split(" ")[0].toLowerCase()}@${q.get("domain")}`; return /nobody/i.test(q.get("full_name")) ? json({ errors: [] }, 404) : json({ data: { email: e, score: 92, verification: { status: status(e) }, sources: [] } }); }
  if (what === "email-verifier") return json({ data: { status: status(q.get("email")), score: 90, smtp_check: true, mx_records: true, accept_all: false } });
  if (what === "domain-finder") return json({ data: { domain: `${q.get("company").toLowerCase().split(" ")[0]}.example` } });
  if (what === "discover") return json({ data: [{ domain: "lanternfish.example", organization: "Lanternfish Labs (sample)" }, { domain: "marigold.example", organization: "Marigold Health (sample)" }] });
  if (what === "multi-domain-search") return json({ data: { emails: body.domains.flatMap((d) => (known(d) ?? []).map(entry(d))) } });
  return null;
}

/* ------------------------------------------------------------------ Claude */

/** Writes from the confirmed claims it's given, and slips in one thing they don't support, so the site's own check has work to do. */
function claude(body) {
  const prompt = body.messages[0].content, claims = JSON.parse(/Confirmed claims:\n(\[[\s\S]*?\n\])/.exec(prompt)?.[1] ?? "[]"), fields = Object.keys(body.output_config?.format?.schema?.properties ?? {});
  const jobs = claims.filter((c) => ["experience", "project", "internship"].includes(c.kind)), line = (c) => c.text.split("\n").map((l) => l.trim()).filter(Boolean).at(-1) ?? "", first = jobs[0];
  const has = (...k) => k.every((x) => fields.includes(x)), said = (c) => (c ? `${line(c).replace(/\.$/, "")}.` : "");
  if (has("headline", "items")) return { headline: "Backend engineer", summary: { text: `Backend engineer. ${said(first)}`, claim_ids: first ? [first.id] : [] }, skills: claims.filter((c) => c.kind === "skill").map((c) => c.id), items: jobs.map((c, i) => ({ claim_id: c.id, bullets: [{ text: said(c), claim_ids: [c.id] }, ...(i ? [] : [{ text: "Led a team of 12 engineers.", claim_ids: [c.id] }])] })) };
  if (has("paragraphs")) return { paragraphs: [...jobs.slice(0, 2).map((c) => ({ text: `${said(c)} That's close to what this role asks for.`, claim_ids: [c.id] })), { text: "I raised revenue by 300% at Google.", claim_ids: [] }] };
  if (has("subject", "body")) return { subject: "Your backend role", body: `I'm applying for the backend role on your team. ${said(first)}\n\nWould it be all right to send you two questions about the role?`, claim_ids: first ? [first.id] : [] };
  if (has("questions")) return { questions: [["technical", "How would you find out why a PostgreSQL query got slow overnight?"], ["technical", "How would you make a payment endpoint safe to call twice?"], ["behavioural", "Tell me about a time a release went wrong."], ["project", `Tell me about ${first?.text.split("\n")[0] ?? "a project you're proud of"}.`], ["ask_them", "What does the first month look like?"]].map(([kind, question]) => ({ kind, question, hint: "Say what you did yourself, and what happened.", claim_ids: kind === "project" && first ? [first.id] : [] })) };
  if (has("works", "improve")) return { works: ["You name the problem before the fix."], improve: ["Say how you measured the result."], unsupported: [], structure: "clear" };
  if (has("answers")) return { answers: [{ index: 0, answer: said(first) || null, claim_ids: first ? [first.id] : [] }] };
  if (has("claims")) return { claims: [{ kind: "project", title: "Rain gauge network", organisation: null, location: null, start: "2023", end: null, current: false, grade: null, description: "Reads 30 rain gauges every minute.", technologies: ["Python"], quote: "Rain gauge network" }] };
  if (has("people")) return { people: [] };
  return {};
}
const message = (body) => json({ id: id("msg"), type: "message", role: "assistant", model: body.model, content: [{ type: "text", text: JSON.stringify(claude(body)) }], stop_reason: "end_turn", stop_sequence: null, usage: { input_tokens: 1800, output_tokens: 400, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 } });

/* ---------------------------------------------------------- Google, Razorpay */

const jwt = (claims) => ["{}", JSON.stringify(claims), "x"].map((x) => Buffer.from(x).toString("base64url")).join(".");
function google(url) {
  if (url.pathname === "/revoke") return json({});
  return json({ access_token: "test-access", refresh_token: "test-refresh", expires_in: 3600, scope: "openid email https://www.googleapis.com/auth/gmail.send", id_token: jwt({ iss: "https://accounts.google.com", aud: process.env.GOOGLE_CLIENT_ID, email: "meera.sample@gmail.example", email_verified: true, exp: Date.now() / 1000 + 3600 }) });
}
async function gmail(req) {
  const raw = Buffer.from((await req.json()).raw, "base64url").toString(), to = /^To: (.*)$/m.exec(raw)?.[1] ?? "";
  if (/slow@/.test(to)) return json({ error: {} }, 503);
  if (/refused@/.test(to)) return json({ error: {} }, 400);
  mkdirSync(path.dirname(OUTBOX), { recursive: true }); appendFileSync(OUTBOX, `${JSON.stringify({ to, raw })}\n`);
  return json({ id: id("gmail"), threadId: id("thread") });
}
const subscriptions = new Map();
async function razorpay(url, req) {
  const [, , what, which, action] = url.pathname.split("/"), now = Math.floor(Date.now() / 1000);
  if (what === "plans") return req.method === "POST" ? json({ id: id("plan") }) : json({ items: [] });
  if (what !== "subscriptions") return null;
  if (!which) { const s = { id: id("sub"), status: "created", plan_id: (await req.json()).plan_id, current_start: null, current_end: null }; subscriptions.set(s.id, s); return json(s); }
  const s = subscriptions.get(which) ?? { id: which, plan_id: "plan_test" };
  Object.assign(s, { status: "active", current_start: s.current_start ?? now, current_end: s.current_end ?? now + 30 * 86_400 });
  subscriptions.set(which, s);
  return action === "cancel" || !action ? json(s) : null;
}

/* ------------------------------------------------------------------ routing */

const HOSTS = {
  "boards-api.greenhouse.io": (u) => greenhouse(u), "api.lever.co": () => json([]), "api.ashbyhq.com": () => json({ jobs: [] }), "remotive.com": remotive, "www.arbeitnow.com": () => json({}, 503), "www.wikidata.org": () => json({ search: [], entities: {} }),
  "api.hunter.io": hunter, "api.anthropic.com": async (u, r) => (u.pathname === "/v1/messages" ? message(await r.json()) : json({ data: [] })), "oauth2.googleapis.com": google, "gmail.googleapis.com": (u, r) => gmail(r), "api.razorpay.com": razorpay,
  "api.github.com": (u) => (u.pathname.endsWith("/repos") ? json([{ name: "night-bus", html_url: "https://github.com/meera-sample/night-bus", description: "Which night buses still run near you", language: "TypeScript", fork: false, archived: false, stargazers_count: 4, pushed_at: new Date().toISOString(), created_at: "2023-01-01T00:00:00Z", topics: [] }]) : json({ login: "meera-sample", bio: "proof-123456" })),
};
const real = globalThis.fetch;
globalThis.fetch = async (input, init) => {
  const url = new URL(input instanceof Request ? input.url : String(input));
  if (HERE.includes(url.hostname)) return real(input, init);
  const answer = await HOSTS[url.hostname]?.(url, new Request(input, { ...init, signal: undefined }));
  if (!answer) throw new TypeError(`The test site doesn't call ${url.hostname}${url.pathname}`);
  return answer;
};

/** Company websites and evidence links are read with node:https rather than fetch. */
const page = (title, body) => `<!doctype html><title>${title}</title><meta name="description" content="A made-up company, used to try things out."><nav><a href="/about">About</a> <a href="/team">Our team</a> <a href="/careers">Careers</a></nav>${body}`;
function website(url) {
  const [, co] = /^(?:careers\.|www\.)?([a-z]+)\.example$/.exec(url.hostname) ?? [], team = TEAMS[co];
  if (url.hostname === "example.test") return [200, "text/html", page("Night bus finder", "<h1>Night bus finder</h1><p>By Meera Sample. Shows which night buses still run near you.</p>")];
  if (!team) return null;
  if (url.pathname === "/robots.txt") return [200, "text/plain", "User-agent: *\nAllow: /\n"];
  const name = `${co[0].toUpperCase()}${co.slice(1)}`;
  if (url.pathname === "/team") return [200, "text/html", page(`Our team at ${name}`, `<h1>Our team</h1>${team.map(([n, t]) => `<div><h3>${n}</h3><p>${t}</p></div>`).join("")}<p>Questions about a job? Write to careers@${co}.example</p>`)];
  return [200, "text/html", page(name, `<h1>${name}</h1><p>${name} is a made-up company, used to try things out. Founded in 2015.</p>`)];
}
const lib = { http: http.request, https: https.request };
for (const [k, m] of [["http", http], ["https", https]]) m.request = (url, options, reply) => {
  const u = url instanceof URL ? url : typeof url === "string" ? new URL(url) : null, host = u?.hostname ?? url?.hostname ?? url?.host ?? "";
  if (HERE.includes(host) || HERE.includes(String(host).split(":")[0])) return lib[k](url, options, reply);
  const req = new PassThrough(), hit = u && website(u);
  req.resume();
  setImmediate(() => {
    if (!hit) return void req.emit("error", Object.assign(new Error(`getaddrinfo ENOTFOUND ${host}`), { code: "ENOTFOUND" }));
    const res = Object.assign(new PassThrough(), { statusCode: hit[0], headers: { "content-type": hit[1] } });
    reply(res); res.end(hit[2]);
  });
  return req;
};
