/**
 * The whole site on this computer, filled with made-up data: its own database, its
 * own build folder, and stand-ins for every outside service (tests/support/outside.mjs).
 *
 *   node tests/support/site.mjs           the production build, as the browser tests use it
 *   node tests/support/site.mjs --dev     rebuilds as you edit
 *   --no-build   skips the build when there is one already
 */
import { spawn } from "node:child_process";
import { existsSync, rmSync } from "node:fs";
import { createServer } from "node:net";
import { API_PORT, OUTBOX, PORT, siteEnv } from "./site-env.mjs";

const dev = process.argv.includes("--dev"), env = { ...process.env, ...siteEnv }, next = "node_modules/next/dist/bin/next";
delete env.NODE_ENV;
const start = (args, extra = {}, stdin = "ignore") => spawn(process.execPath, args, { env: { ...env, ...extra }, stdio: [stdin, "inherit", "inherit"] });
const run = (args, extra) => new Promise((ok, no) => start(args, extra).on("exit", (code) => (code ? no(new Error(`${args.at(-1)} stopped with code ${code}`)) : ok())));

// Starting wipes the test database, so two of these at once would pull it out from under each other.
await new Promise((ok) => createServer().once("error", () => { console.error("The test site is already running or starting. Wait for it, or stop it first."); process.exit(1); }).listen(PORT + 1, "127.0.0.1", ok));

const database = start(["--import", "tsx", "scripts/local-supabase.ts", "--fresh"], { LOCAL_STOP_WITH_STDIN: "1" }, "pipe");
let web, closing = false;
const close = (code = 0) => {
  if (closing) return;
  closing = true;
  web?.kill();
  database.on("exit", () => process.exit(code));
  database.stdin.end();
  setTimeout(() => process.exit(code), 8000).unref();
};
for (const s of ["SIGINT", "SIGTERM"]) process.on(s, () => close());
database.on("exit", () => close(1));
try {
  for (let i = 0; ; i++) {
    if (await fetch(`http://127.0.0.1:${API_PORT}/local/ready`).then((r) => r.ok, () => false)) break;
    if (i > 240) throw new Error("The test database didn't start.");
    await new Promise((r) => setTimeout(r, 250));
  }
  rmSync(OUTBOX, { force: true });
  await run(["--import", "./scripts/outside-next.mjs", "--import", "tsx", "scripts/sample-data.ts"]);
  if (!dev && !(process.argv.includes("--no-build") && existsSync(".next-test/BUILD_ID"))) await run([next, "build"]);
  web = start([next, dev ? "dev" : "start", "-p", String(PORT), "-H", "localhost"], { NODE_OPTIONS: "--import=./tests/support/outside.mjs" });
  web.on("exit", () => close(1));
} catch (e) { console.error(e); close(1); }
