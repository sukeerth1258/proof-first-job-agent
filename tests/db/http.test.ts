import { createHmac } from "node:crypto";
import type { PGlite } from "@electric-sql/pglite";
import { beforeAll, beforeEach, expect, it, vi } from "vitest";
import type { Viewer } from "@/server/auth";
import { newUser, testDb } from "../support/pg";
import { boardOpen, person, reset, stubNetwork } from "../support/world";

let me: Viewer | null = null;
const kick = vi.hoisted(() => vi.fn());
vi.mock("@/server/auth", () => ({ viewer: async () => me }));
vi.mock("@/server/kick", () => ({ kick }));
const { POST: rpc } = await import("@/app/api/rpc/[name]/route");
const { GET: tick } = await import("@/app/api/cron/tick/route");
const { POST: hook } = await import("@/app/api/webhooks/razorpay/route");
const { POST: ext, OPTIONS: preflight } = await import("@/app/api/ext/[action]/route");
const { GET: doc } = await import("@/app/api/documents/[id]/route");
const { GET: exportFile } = await import("@/app/api/export/[kind]/[id]/route");
const { createExtensionToken } = await import("@/server/services/submission");
const { resetEnvForTests } = await import("@/server/env");

const HOME = "http://localhost:3000";
let pg: PGlite, u: string;
beforeAll(async () => { pg = await testDb(); stubNetwork(); });
beforeEach(async () => { reset(); boardOpen(); kick.mockClear(); u = await newUser(pg); me = { userId: u, email: "a@test.example", role: "user", status: "active" }; });

const call = (name: string, body: unknown = {}, headers: Record<string, string> = { origin: HOME }) =>
  rpc(new Request(`${HOME}/api/rpc/${name}`, { method: "POST", headers: { "content-type": "application/json", ...headers }, body: typeof body === "string" ? body : JSON.stringify(body) }), { params: Promise.resolve({ name }) });
const code = async (r: Response) => [r.status, ((await r.json()) as { error?: { code: string } }).error?.code];

it("refuses calls from other sites, signed-out people and suspended accounts", async () => {
  expect(await code(await call("notices.list", {}, { origin: "https://evil.example" }))).toEqual([403, "bad_origin"]);
  expect(await code(await call("notices.list", {}, {}))).toEqual([403, "bad_origin"]);
  expect((await call("notices.list", {}, { "sec-fetch-site": "same-origin" })).status).toBe(200);
  me = null;
  expect(await code(await call("notices.list"))).toEqual([401, "signed_out"]);
  me = { userId: u, email: "", role: "user", status: "suspended" };
  expect(await code(await call("notices.list"))).toEqual([403, "account_suspended"]);
});
it("hides admin calls from everyone else, and unknown names from everyone", async () => {
  expect(await code(await call("admin.sync"))).toEqual([404, "not_found"]);
  expect((await call("constructor")).status).toBe(404);
  expect((await call("__proto__")).status).toBe(404);
  me!.role = "admin";
  expect((await call("admin.setting", { key: "follow_up_days", value: 7 })).status).toBe(200);
});
it("checks input on the server and explains problems in plain words", async () => {
  const r = await call("claims.add", { kind: "skill", title: "" });
  expect(r.status).toBe(400);
  expect(JSON.stringify(await r.json())).not.toMatch(/zod|expected|stack/i);
  expect((await call("notices.list", "{not json")).status).toBe(400);
  expect((await call("notices.list", JSON.stringify({ x: "a".repeat(1_000_100) }))).status).toBe(413);
});
it("never shows a person somebody else's rows by ID", async () => {
  const { exp } = await person(u);
  me = { userId: await newUser(pg), email: "", role: "user", status: "active" };
  await call("claims.decide", { ids: [exp], decision: "delete" });
  expect((await pg.query("select 1 from claims where id = $1", [exp])).rows).toHaveLength(1);
  expect((await doc(new Request(`${HOME}/api/documents/x`), { params: Promise.resolve({ id: exp }) })).status).toBe(404);
  expect((await exportFile(new Request(`${HOME}/api/export/resume/x`), { params: Promise.resolve({ kind: "resume", id: exp }) })).status).toBe(404);
});
it("limits how often a call can be made, per person", async () => {
  for (let i = 0; i < 6; i++) await call("extension.pair");
  for (let i = 0; i < 4; i++) await call("extension.pair");
  expect(await code(await call("extension.pair"))).toEqual([429, "slow_down"]);
  me = { ...me!, userId: await newUser(pg) };
  expect((await call("extension.pair")).status).toBe(200);
});
it("starts background work only after calls that queue some", async () => {
  await call("notices.list");
  expect(kick).not.toHaveBeenCalled();
  await call("claims.decide", { ids: [crypto.randomUUID()], decision: "confirm" });
  expect(kick).toHaveBeenCalledWith("now");
});
it("runs the schedule only for the holder of the secret", async () => {
  expect((await tick(new Request(`${HOME}/api/cron/tick`))).status).toBe(401);
  expect((await tick(new Request(`${HOME}/api/cron/tick`, { headers: { authorization: "Bearer wrong" } }))).status).toBe(401);
});
it("accepts a payment webhook only with a valid signature", async () => {
  Object.assign(process.env, { RAZORPAY_KEY_ID: "rzp_test_x", RAZORPAY_KEY_SECRET: "s", RAZORPAY_WEBHOOK_SECRET: "hook" });
  resetEnvForTests();
  const raw = JSON.stringify({ event: "payment.captured", payload: {} });
  const send = (sig: string) => hook(new Request(`${HOME}/api/webhooks/razorpay`, { method: "POST", body: raw, headers: { "x-razorpay-signature": sig, "x-razorpay-event-id": "evt_1" } }));
  expect((await send("00")).status).toBe(400);
  expect((await send(createHmac("sha256", "hook").update(raw).digest("hex"))).status).toBe(200);
  for (const k of ["RAZORPAY_KEY_ID", "RAZORPAY_KEY_SECRET", "RAZORPAY_WEBHOOK_SECRET"]) delete process.env[k];
  resetEnvForTests();
});
it("lets only our own extension read replies, and only with a live token", async () => {
  process.env.EXTENSION_ID = "abcdefghijklmnopabcdefghijklmnop"; resetEnvForTests();
  const ours = `chrome-extension://${process.env.EXTENSION_ID}`, { token } = await createExtensionToken(u);
  const send = (h: Record<string, string>) => ext(new Request(`${HOME}/api/ext/lookup`, { method: "POST", headers: h, body: JSON.stringify({ url: "https://boards.greenhouse.io/acme/jobs/1" }) }), { params: Promise.resolve({ action: "lookup" }) });
  expect(preflight(new Request(`${HOME}/api/ext/lookup`, { method: "OPTIONS", headers: { origin: ours } })).headers.get("access-control-allow-origin")).toBe(ours);
  expect(preflight(new Request(`${HOME}/api/ext/lookup`, { method: "OPTIONS", headers: { origin: "https://evil.example" } })).headers.get("access-control-allow-origin")).toBeNull();
  expect((await send({ origin: "https://evil.example", authorization: `Bearer ${token}` })).status).toBe(403);
  expect((await send({ origin: ours, authorization: "Bearer nope" })).status).toBe(401);
  const good = await send({ origin: ours, authorization: `Bearer ${token}` });
  expect([good.status, good.headers.get("access-control-allow-origin")]).toEqual([200, ours]);
  delete process.env.EXTENSION_ID; resetEnvForTests();
});
