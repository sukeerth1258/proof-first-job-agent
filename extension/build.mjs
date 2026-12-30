// npm run extension:build   builds extension/dist for the site in APP_URL
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { build } from "esbuild";
import { icon } from "../scripts/icon.mjs";

const fromFile = existsSync(".env.local") ? readFileSync(".env.local", "utf8").match(/^APP_URL=(.+)$/m)?.[1]?.trim() : undefined;
const app = new URL(process.env.APP_URL || fromFile || "http://localhost:3000").origin, test = process.env.EXTENSION_TEST === "1", out = process.env.EXTENSION_OUT || "extension/dist";
if (!app.startsWith("https://") && !/^http:\/\/(localhost|127\.0\.0\.1)(:|$)/.test(app)) throw new Error("APP_URL must use https, except on this computer.");
const hosts = ["boards.greenhouse.io", "job-boards.greenhouse.io", "job-boards.eu.greenhouse.io", "jobs.lever.co", "jobs.eu.lever.co", "jobs.ashbyhq.com"].map((h) => `https://${h}/*`);

rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
await build({ entryPoints: ["background", "content", "options"].map((n) => `extension/src/${n}.ts`), outdir: out, bundle: true, format: "iife", target: "chrome120", alias: { "@": "./src" }, define: { __APP__: JSON.stringify(app), __TEST__: String(test) }, minify: !test, legalComments: "none", logLevel: "warning" });
for (const f of ["options.html", "options.css"]) cpSync(`extension/src/${f}`, `${out}/${f}`);
const icons = Object.fromEntries([16, 32, 48, 128].map((n) => { writeFileSync(`${out}/icon-${n}.png`, icon(n)); return [n, `icon-${n}.png`]; }));
writeFileSync(`${out}/manifest.json`, JSON.stringify({
  manifest_version: 3, name: "Proof First helper", version: "0.1.0", minimum_chrome_version: "120",
  description: "Fills in applications you've approved in Proof First. You read them through and send them yourself.",
  icons, action: { default_popup: "options.html", default_icon: icons }, options_ui: { page: "options.html", open_in_tab: true },
  background: { service_worker: "background.js" }, permissions: ["storage"], host_permissions: [`${app}/*`],
  content_scripts: [{ matches: hosts, js: ["content.js"], run_at: "document_idle" }],
  content_security_policy: { extension_pages: "script-src 'self'; object-src 'none'" },
}, null, 2));
console.log(`Built ${out} for ${app}${test ? " (test build)" : ""}`);
