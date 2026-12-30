import type { PGlite } from "@electric-sql/pglite";
import { beforeAll, beforeEach, expect, it, vi } from "vitest";
vi.hoisted(() => Object.assign(process.env, { GOOGLE_CLIENT_ID: "test", GOOGLE_CLIENT_SECRET: "test", RAZORPAY_KEY_ID: "rzp_test", RAZORPAY_KEY_SECRET: "secret", RAZORPAY_WEBHOOK_SECRET: "hook" }));
import { encrypt, hmac } from "@/server/crypto";
import { db } from "@/server/db";
import { buildMime } from "@/server/providers/gmail";
import { billingOverview, confirmCheckout, razorpayWebhook, savePlan, startCheckout } from "@/server/services/billing";
import { addContactByHand, getContact } from "@/server/services/contacts";
import { approveEmail, deleteDrafts, draftEmail, draftFollowUp, finishGmail, footer, getDraft, gmailStatus, listFollowUps, listSent, markReplied, optOut, reviewEmail, saveDraft, settleUnknown, startGmail, undoEmail } from "@/server/services/email";
import { sql } from "@/server/sql";
import { newUser, testDb } from "../support/pg";
import { boardOpen, calls, credits, newJob, on, person, reply, reset, stubNetwork, work } from "../support/world";

let pg: PGlite, u: string, n = 0;
const sends = () => calls.filter((c) => /gmail\.googleapis/.test(c.url));
const mime = () => Buffer.from(JSON.parse(String(sends()[0]!.body)).raw, "base64url").toString();
beforeAll(async () => { pg = await testDb(); stubNetwork(); });
beforeEach(async () => {
  reset(); boardOpen(); on(/gmail\.googleapis/, () => reply({ id: "msg-1", threadId: "t-1" }));
  u = await newUser(pg); await person(u);
  await db.all(sql`insert into oauth_connections (user_id, provider, account_email, scopes, access_token_enc, refresh_token_enc, expires_at) values (${u}, 'google', 'asha@gmail.example', '{}', ${encrypt("at", `google:${u}`)}, ${encrypt("rt", `google:${u}`)}, now() + interval '1 hour')`);
});
async function draft(o: { status?: string; origin?: string; email?: string } = {}) {
  const job = await newJob();
  const co = (await db.one<{ company_id: string }>(sql`select company_id from jobs where id = ${job.id}`))!.company_id;
  const email = o.email ?? `ravi${++n}@acme.example`;
  const c = await getContact(u, await addContactByHand(u, { companyId: co, name: "Ravi Menon", title: "Engineering Manager", email, sourceUrl: null }));
  await db.all(sql`update contact_emails set status = ${o.status ?? "valid"}, last_checked_at = now(), origin = ${o.origin ?? "provider"} where id = ${c.emails[0]!.id}`);
  return { id: await draftEmail(u, { contactEmailId: c.emails[0]!.id, jobId: job.id, useClaude: false }), contactEmailId: c.emails[0]!.id, jobId: job.id, email };
}
const send = async (id: string) => { await approveEmail(u, id, (await reviewEmail(u, id)).hash); };

it("sends nothing until approval and the undo window have both passed", async () => {
  const { id } = await draft();
  await work(); expect(sends()).toHaveLength(0);
  await send(id); await undoEmail(u, id); await work();
  expect(sends()).toHaveLength(0);
  await send(id); await work(); await work();
  expect(sends()).toHaveLength(1);
  const m = mime();
  expect(m).toContain('To: "Ravi Menon" <ravi'); expect(m).toMatch(/List-Unsubscribe: <http:\/\/localhost:3000\/u\//);
  expect((await listSent(u))[0]).toMatchObject({ status: "sent", gmail_message_id: "msg-1" });
  expect(await credits(u, "emails")).toBe(1);
});
it("won't send something edited after approval", async () => {
  const { id } = await draft();
  await send(id);
  await db.all(sql`update email_drafts set body = 'Changed behind its back' where id = ${id}`);
  await work();
  expect(sends()).toHaveLength(0);
  expect(await getDraft(u, id)).toMatchObject({ status: "failed" });
});
it.each([["invalid", "provider"], ["unverified", "inferred"]])("blocks an address that is %s and %s", async (status, origin) => {
  const { id } = await draft({ status, origin });
  await expect(send(id)).rejects.toMatchObject({ status: 400 });
});
it("warns about an accept-all address", async () => expect((await reviewEmail(u, (await draft({ status: "accept_all" })).id)).cautions).toHaveLength(1));
it("never sends the same outreach twice", async () => {
  const a = await draft();
  await send(a.id); await work();
  const again = await draftEmail(u, { contactEmailId: a.contactEmailId, jobId: a.jobId, useClaude: false });
  await expect(send(again)).rejects.toThrow(/already written/);
});
it("leaves an unclear send for the person to settle, and never retries it", async () => {
  on(/gmail\.googleapis/, () => { throw new TypeError("socket closed"); });
  const { id } = await draft();
  await send(id); await work(); await work();
  expect(sends()).toHaveLength(1);
  expect(await getDraft(u, id)).toMatchObject({ status: "unknown" });
  await settleUnknown(u, id, false);
  expect(await getDraft(u, id)).toMatchObject({ status: "draft" });
  expect(await credits(u, "emails")).toBe(0);
  on(/gmail\.googleapis/, () => reply({ id: "msg-2", threadId: "t" }));
  await send(id); await work();
  expect(await getDraft(u, id)).toMatchObject({ status: "sent" });
});
it("returns the credit when Gmail refuses", async () => {
  on(/gmail\.googleapis/, () => reply({ error: { message: "Invalid To header" } }, 400));
  const { id } = await draft();
  await send(id); await work();
  expect(await getDraft(u, id)).toMatchObject({ status: "failed" }); expect(await credits(u, "emails")).toBe(0);
});
it("honours an opt-out across every account, and rejects a forged link", async () => {
  const a = await draft();
  const token = footer(a.id).split("/u/")[1]!;
  await expect(optOut(`${a.id}.${"0".repeat(32)}`)).rejects.toMatchObject({ status: 404 });
  await optOut(token); await optOut(token);
  await expect(send(a.id)).rejects.toThrow(/do-not-contact/);
  u = await newUser(pg); await person(u);
  await expect(draft({ email: a.email })).rejects.toMatchObject({ code: "do_not_contact" });
});
it("keeps to the daily limit", async () => {
  const { id } = await draft();
  await db.all(sql`update preferences set daily_email_limit = 0 where user_id = ${u}`);
  await expect(send(id)).rejects.toThrow(/limit of 0/);
});
it("suggests one follow-up, sends it only on approval, and drops it on a reply", async () => {
  const a = await draft(); await send(a.id); await work();
  const [f] = await listFollowUps(u);
  expect(new Date(f!.due_at).getTime()).toBeGreaterThan(Date.now() + 6 * 864e5);
  const d = await draftFollowUp(u, f!.id); await work();
  expect(sends()).toHaveLength(1); expect((await getDraft(u, d)).kind).toBe("follow_up");
  await markReplied(u, (await listSent(u))[0]!.id);
  expect((await listFollowUps(u))[0]!.status).toBe("cancelled");
});
it("puts the reminder back when a follow-up's draft is thrown away", async () => {
  const { id } = await draft();
  await send(id); await work();
  const [f] = await listFollowUps(u), d = await draftFollowUp(u, f!.id);
  expect((await listFollowUps(u))[0]).toMatchObject({ status: "drafted", draft_id: d });
  expect(await deleteDrafts(u, [d])).toBe(1);
  expect((await listFollowUps(u))[0]).toMatchObject({ status: "scheduled", draft_id: null });
  const again = await draftFollowUp(u, f!.id);
  await markReplied(u, (await listSent(u))[0]!.id);
  expect((await reviewEmail(u, again)).cautions.join()).toContain("recorded a reply");
});
it("keeps showing what was approved after the documents and the account change", async () => {
  const { id } = await draft();
  await send(id); await work();
  await db.all(sql`update oauth_connections set account_email = 'other@gmail.example' where user_id = ${u}`);
  expect((await reviewEmail(u, id)).preview).toMatchObject({ from: "asha@gmail.example" });
  expect((await reviewEmail(u, (await draft()).id)).preview.from).toBe("other@gmail.example");
});
it("can't be tricked into adding headers", () => {
  const m = buildMime({ from: { name: "A\r\nBcc: x@evil.example", email: "a@x.example" }, to: { name: "ஆஷா", email: "b@x.example" }, subject: "Hi\r\nBcc: y@evil.example", body: "x", attachments: [] });
  expect(m).not.toMatch(/^Bcc:/m); expect(m).toContain("=?UTF-8?B?");
  expect(() => buildMime({ from: { name: "", email: "a@x.example" }, to: { name: null, email: "b@x.example>, c@x.example" }, subject: "", body: "", attachments: [] })).toThrow();
});
it("refuses a Gmail sign-in started by someone else", async () => {
  const other = await newUser(pg);
  const state = encrypt(JSON.stringify({ userId: other, verifier: "v", at: Date.now() }), "oauth-state");
  await expect(finishGmail(u, "code", state)).rejects.toMatchObject({ status: 400 });
  await expect(finishGmail(u, "code", "junk")).rejects.toMatchObject({ status: 400 });
  expect((await gmailStatus(u)).account).toBe("asha@gmail.example");
});
it("comes back to the page Gmail was connected from, and nowhere else", async () => {
  on(/oauth2\.googleapis/, () => reply({ access_token: "a", refresh_token: "r", expires_in: 3600, scope: "openid email https://www.googleapis.com/auth/gmail.send", id_token: `x.${Buffer.from(JSON.stringify({ email: "asha@gmail.example", email_verified: true })).toString("base64url")}.x` }));
  const state = (next?: string) => new URL(startGmail(u, "a@b.example", next)).searchParams.get("state")!, page = `/email/${crypto.randomUUID()}`;
  expect(await finishGmail(u, "code", state(page))).toEqual({ account: "asha@gmail.example", next: page });
  for (const bad of ["https://evil.example", "//evil.example", "/email/../admin", "/settings?x=1", "/email\n"]) expect((await finishGmail(u, "code", state(bad))).next).toBeNull();
});
it("saves edits and keeps attachments the person owns", async () => {
  const { id } = await draft();
  await saveDraft(u, id, { subject: "New", body: "Hello", attachResumeId: null, attachLetterId: null });
  expect(await getDraft(u, id)).toMatchObject({ subject: "New", status: "draft" });
  await expect(getDraft(await newUser(pg), id)).rejects.toMatchObject({ status: 404 });
});
it("grants a plan only on Razorpay's word", async () => {
  on(/razorpay\.com\/v1\/plans/, () => reply({ id: "plan_1" }));
  on(/razorpay\.com\/v1\/subscriptions$/, () => reply({ id: "sub_9", status: "created" }));
  const now = Math.floor(Date.now() / 1000);
  let status = "created";
  on(/subscriptions\/sub_9$/, () => reply({ id: "sub_9", status, plan_id: "plan_1", current_start: status === "created" ? null : now - 60, current_end: status === "created" ? null : now + 2_592_000 }));
  const pro = (await billingOverview(u)).plans.find((p) => p.id === "pro")!;
  expect(pro.price_minor).toBe(49900);
  await savePlan(u, "pro", { name: pro.name, description: pro.description, priceMinor: 49900, allowances: pro.allowances, active: true });
  await startCheckout(u, "pro");
  await expect(confirmCheckout(u, { paymentId: "pay_1", subscriptionId: "sub_9", signature: "bad" })).rejects.toMatchObject({ status: 400 });
  expect((await billingOverview(u)).current.plan_id).toBe("free");
  const raw = JSON.stringify({ event: "subscription.charged", payload: { subscription: { entity: { id: "sub_9", status: "active" } }, payment: { entity: { id: "pay_1", amount: 49900, currency: "INR", status: "captured" } } } });
  await expect(razorpayWebhook(raw, "bad", "e1")).rejects.toMatchObject({ code: "bad_signature" });
  status = "active";
  await razorpayWebhook(raw, hmac(raw, "hook"), "e1"); await razorpayWebhook(raw, hmac(raw, "hook"), "e1");
  const b = await billingOverview(u);
  expect(b.current.plan_id).toBe("pro"); expect(b.payments).toHaveLength(1);
});
