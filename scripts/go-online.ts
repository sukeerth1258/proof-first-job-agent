/**
 * npm run go-online
 * Fills in a Vercel project's settings, applies the database migrations and deploys. Safe to run again.
 * You type the secrets here. They go to your own .env.online (which git ignores), your database and your Vercel project,
 * and are never printed.
 */
import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { cpSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import postgres from "postgres";
import { databaseSsl } from "../src/lib/database-url";
import { migrate } from "./migrate";

const FILE = ".env.online", VERCEL = "vercel@69.11.0";
const saved: Record<string, string> = existsSync(FILE) ? Object.fromEntries(readFileSync(FILE, "utf8").split("\n").flatMap((l) => { const m = l.match(/^([A-Z_]+)=(.+)$/); return m ? [[m[1]!, m[2]!.trim()]] : []; })) : {};
const keep = () => writeFileSync(FILE, ["# Written by npm run go-online. These are live secrets: keep a safe copy of ENCRYPTION_KEY, and never share this file.", ...Object.entries(saved).map(([k, v]) => `${k}=${v}`), ""].join("\n"), { mode: 0o600 });
const fail = (m: string): never => { console.error(`\n${m}`); process.exit(1); };

for (const k of ["VERCEL_TEAM", "VERCEL_PROJECT", "SUPABASE_REF", "SUPABASE_REGION", "APP_URL", "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY"])
  if (!saved[k]) fail(`${FILE} needs ${k}. DEPLOYMENT.md lists what goes in it.`);

/** Reads a line without showing it. */
function secret(question: string): Promise<string> {
  const { stdin, stdout } = process;
  if (!stdin.isTTY) fail("Run this in a terminal, so you can type into it.");
  stdout.write(question);
  return new Promise((resolve) => {
    let v = "";
    stdin.setRawMode(true); stdin.resume(); stdin.setEncoding("utf8");
    const on = (chunk: string) => {
      // Terminals wrap pasted text in markers.
      for (const c of chunk.replace(/\u001b\[20[01]~/g, "")) {
        if (c === "\u0003") { stdin.setRawMode(false); stdout.write("\n"); process.exit(130); }
        else if (c === "\r" || c === "\n") { stdin.off("data", on); stdin.setRawMode(false); stdin.pause(); stdout.write(` (${v.trim().length} characters)\n`); return resolve(v.trim()); }
        else if (c === "\u007f" || c === "\b") v = v.slice(0, -1);
        else if (c >= " ") v += c;
      }
    };
    stdin.on("data", on);
  });
}

/** Which of Supabase's two connection hosts this project is on, and whether the password is right. */
async function connect(password: string): Promise<string | null> {
  for (const n of [0, 1]) {
    const url = `postgresql://postgres.${saved.SUPABASE_REF}:${encodeURIComponent(password)}@aws-${n}-${saved.SUPABASE_REGION}.pooler.supabase.com:5432/postgres`;
    const sql = postgres(url, { ...databaseSsl(url), max: 1, connect_timeout: 15, onnotice: () => {} });
    try { await sql`select 1`; return url; }
    catch (e) { const m = e instanceof Error ? e.message : String(e); if (/password/i.test(m)) console.log("Supabase says that password is wrong."); else if (!/tenant|not found/i.test(m)) console.log(`Couldn't connect: ${m}`); }
    finally { await sql.end({ timeout: 2 }); }
  }
  return null;
}

console.log("1 of 5  Database");
let session = saved.DATABASE_URL?.replace(":6543/", ":5432/");
// The password may be written in the file instead. It's taken out again once it has worked.
if (!session && saved.DATABASE_PASSWORD) session = (await connect(saved.DATABASE_PASSWORD)) ?? fail(`Couldn't connect with the DATABASE_PASSWORD in ${FILE}. Correct it and run this again.`);
for (let tries = 0; !session; tries++) {
  if (tries === 3) fail("Three tries didn't work. Reset the password in Supabase, then run this again.");
  session = (await connect(await secret("Database password: "))) ?? undefined;
}
saved.DATABASE_URL = session.replace(":5432/", ":6543/"); delete saved.DATABASE_PASSWORD; keep();
console.log(`Migrations applied: ${(await migrate(session)).join(", ") || "nothing new"}`);

console.log("\n2 of 5  Supabase secret key");
saved.NEXT_PUBLIC_SUPABASE_URL = `https://${saved.SUPABASE_REF}.supabase.co`;
/** Null when Supabase accepts the key, otherwise what's wrong with it. */
async function problem(key: string): Promise<string | null> {
  if (!key.startsWith("sb_secret_")) return "That isn't a secret key. It starts with sb_secret_.";
  const r = await fetch(`${saved.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/bucket/documents`, { headers: { apikey: key, authorization: `Bearer ${key}` } });
  return r.ok ? null : `Supabase didn't accept that key (${r.status}).`;
}
if (saved.SUPABASE_SECRET_KEY) { const p = await problem(saved.SUPABASE_SECRET_KEY); if (p) fail(`${p} Correct SUPABASE_SECRET_KEY in ${FILE} and run this again.`); }
for (let tries = 0; !saved.SUPABASE_SECRET_KEY; tries++) {
  if (tries === 3) fail("Three tries didn't work. Check the key in Supabase, then run this again.");
  const key = await secret("Secret key (starts with sb_secret_): ");
  const p = await problem(key);
  if (p) console.log(p); else saved.SUPABASE_SECRET_KEY = key;
}
// Checked with a free request, so a wrong key is caught here and not by the first person who asks for a letter.
if (saved.ANTHROPIC_API_KEY) {
  const r = await fetch("https://api.anthropic.com/v1/models?limit=1", { headers: { "x-api-key": saved.ANTHROPIC_API_KEY, "anthropic-version": "2023-06-01" } });
  if (!r.ok) fail(`Claude didn't accept ANTHROPIC_API_KEY (${r.status}). Correct it in ${FILE}, or remove that line, and run this again.`);
  console.log("Claude accepted its key.");
}
saved.ENCRYPTION_KEY ??= randomBytes(32).toString("base64");
saved.CRON_SECRET ??= randomBytes(24).toString("hex");
keep();
console.log("Accepted.");

const vercel = (args: string[], input?: string) => spawnSync("npx", ["--yes", VERCEL, ...args], {
  shell: process.platform === "win32", encoding: "utf8", input, stdio: [input === undefined ? "inherit" : "pipe", input === undefined ? "inherit" : "pipe", input === undefined ? "inherit" : "pipe"],
});

console.log("\n3 of 5  Vercel sign-in");
if (vercel(["whoami"], "").status !== 0 && vercel(["login"]).status !== 0) fail("Vercel sign-in didn't finish. Run this again.");
// Named on every call instead of using `vercel link`, which writes to .env.local.
const target = ["--project", saved.VERCEL_PROJECT!, "--scope", saved.VERCEL_TEAM!];

console.log("\n4 of 5  Settings");
const open = new Set(["APP_URL", "NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY"]);
// Sent only when they're filled in.
const SERVICES = ["ANTHROPIC_API_KEY", "ADZUNA_APP_ID", "ADZUNA_APP_KEY", "JSEARCH_API_KEY", "JSEARCH_HOST", "HUNTER_API_KEY", "APOLLO_API_KEY", "SNOV_CLIENT_ID", "SNOV_CLIENT_SECRET", "GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET", "RAZORPAY_KEY_ID", "RAZORPAY_KEY_SECRET", "RAZORPAY_WEBHOOK_SECRET", "GITHUB_TOKEN", "EXTENSION_ID"];
for (const k of [...open, "DATABASE_URL", "SUPABASE_SECRET_KEY", "ENCRYPTION_KEY", "CRON_SECRET", ...SERVICES.filter((s) => saved[s])]) {
  // The value goes in by standard input, so it never appears in a command line.
  const r = vercel(["env", "add", k, "--environment", "production", "--force", "--confirm-name", k, open.has(k) ? "--no-sensitive" : "--sensitive", "--yes", ...target], saved[k]!);
  if (r.status !== 0) fail(`Couldn't save ${k}: ${(r.stderr || r.stdout || "no reason given").replaceAll(saved[k]!, "…").slice(-400)}`);
  console.log(`Saved ${k}`);
}

console.log("\n5 of 5  Deploy");
// Vercel's tool doesn't follow .gitignore, so it's given a copy holding only what the site is built from.
const SEND = ["src", "public", "package.json", "package-lock.json", "next.config.ts", "tsconfig.json", "vercel.json"];
const copy = mkdtempSync(path.join(tmpdir(), "go-online-"));
for (const f of SEND) if (existsSync(f)) cpSync(f, path.join(copy, f), { recursive: true });
const sent = readdirSync(copy, { recursive: true, encoding: "utf8" }), stray = sent.filter((f) => /(^|[\\/])\.(env|local|vercel)/.test(f));
if (stray.length) fail(`Stopped: ${stray[0]} should never leave this computer.`);
console.log(`Sending ${sent.length} files and folders: ${SEND.filter((f) => existsSync(f)).join(", ")}`);
if (process.argv.includes("--check")) { console.log(copy); process.exit(0); }
const deployed = vercel(["deploy", "--prod", "--yes", "--cwd", process.platform === "win32" ? `"${copy}"` : copy, ...target]).status === 0;
rmSync(copy, { recursive: true, force: true });
if (!deployed) fail("The deployment failed. The reason is above.");
console.log(`\nDone. The site is at ${saved.APP_URL}`);
process.exit(0);
