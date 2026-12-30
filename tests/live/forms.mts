/**
 * npm run test:live-forms
 * Opens one real application form each on Lever, Greenhouse and Ashby, and lets the extension fill it with
 * made-up details. It uploads nothing and never submits. Run it now and then: these pages change without notice.
 */
import { execFileSync } from "node:child_process";
import { rmSync } from "node:fs";
import http from "node:http";
import { resolve } from "node:path";
import { chromium } from "@playwright/test";
const ext = resolve("extension/dist-live"), only = process.argv[2];
execFileSync(process.execPath, ["extension/build.mjs"], { env: { ...process.env, APP_URL: "http://localhost:3999", EXTENSION_TEST: "1", EXTENSION_OUT: ext }, stdio: "inherit" });
const jobs = await (await fetch("https://api.ashbyhq.com/posting-api/job-board/linear")).json() as { jobs: { id: string; applyUrl: string }[] };
const gh = await (await fetch("https://boards-api.greenhouse.io/v1/boards/gitlab/jobs")).json() as { jobs: { id: number }[] };
const lever = await (await fetch("https://api.lever.co/v0/postings/leverdemo?mode=json&limit=1")).json() as { applyUrl: string }[];
const pages: Record<string, string> = { lever: lever[0]!.applyUrl, greenhouse: `https://job-boards.greenhouse.io/gitlab/jobs/${gh.jobs[0]!.id}`, ashby: jobs.jobs[0]!.applyUrl };
const match = { id: "00000000-0000-4000-8000-000000000001", status: "prepared", title: "Test role", company: "Test Co", url: "https://x", hasLetter: false, letterText: null,
  applicant: { name: "Test Person", email: "test.person@example.com", phone: "+91 00000 00000", linkedin: "https://www.linkedin.com/in/test-person-example", github: "https://github.com/test-person-example", portfolio: "https://example.com", location: "Bengaluru, India" }, answers: [] };
const events: string[] = [];
const server = http.createServer((req, res) => { let b = ""; req.on("data", (c) => (b += c)); req.on("end", () => {
  const send = (s: number, d: unknown) => { res.writeHead(s, { "content-type": "application/json" }); res.end(JSON.stringify(d)); };
  if (req.url!.endsWith("/lookup")) return send(200, { data: { waiting: [], match: JSON.parse(b).url ? match : null } });
  if (req.url!.endsWith("/event")) { events.push(JSON.parse(b).type); return send(200, { data: null }); }
  send(404, { error: { code: "x", message: "No file in this check." } });
}); }).listen(3999);
const ctx = await chromium.launchPersistentContext("", { channel: "chromium", headless: true, args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`] });
const sw = ctx.serviceWorkers()[0] ?? (await ctx.waitForEvent("serviceworker"));
const id = sw.url().split("/")[2]!;
const opt = await ctx.newPage(); await opt.goto(`chrome-extension://${id}/options.html`); await opt.fill("#token", "t"); await opt.click("form button"); await opt.waitForSelector("text=Connected.", { timeout: 8000 });
await Promise.all(Object.entries(pages).filter(([k]) => !only || k === only).map(async ([name, url]) => {
  const p = await ctx.newPage();
  // Belt and braces: nothing may leave this browser for the employer while we type.
  await p.route("**/*", (r) => (["POST", "PUT", "PATCH"].includes(r.request().method()) && !/graphql|api\/non-user/.test(r.request().url()) ? r.abort() : r.continue()));
  await p.goto(url, { waitUntil: "load", timeout: 40_000 });
  await p.waitForTimeout(2500);
  const btn = p.locator("proof-first-helper .go", { hasText: "Fill in this form" });
  await btn.click({ timeout: 15_000 });
  await p.waitForSelector("proof-first-helper summary, proof-first-helper .warn", { timeout: 30_000 });
  const rows = await p.locator("proof-first-helper li").evaluateAll((l) => l.map((x) => x.textContent!.slice(0, 120)));
  const note = await p.locator("proof-first-helper .body > p").first().textContent();
  const values = await p.evaluate(() => [...document.querySelectorAll("input")].filter((i) => i.value && !["hidden", "radio", "checkbox"].includes(i.type)).map((i) => `${i.name || i.id}=${i.value}`));
  const invalid = await p.locator("[aria-invalid=true]").count();
  const submit = await p.evaluate(() => document.querySelector("form button[type=submit], #btn-submit, .ashby-application-form-submit-button")?.textContent);
  console.log(`\n=== ${name} ${url}\n${note}\n${rows.join("\n")}\nVALUES ${values.join(" | ")}\ninvalid=${invalid} submit=${submit}`);
}));
console.log("\nevents", events.join(","));
await ctx.close(); server.close(); rmSync(ext, { recursive: true, force: true });
