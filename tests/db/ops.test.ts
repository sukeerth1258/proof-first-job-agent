import type { PGlite } from "@electric-sql/pglite";
import { beforeAll, expect, it } from "vitest";
import { db } from "@/server/db";
import { charge, metered, rateLimited, refund } from "@/server/ops";
import { sql } from "@/server/sql";
import { decrypt, encrypt, hashJson } from "@/server/crypto";
import { newUser, testDb } from "../support/pg";

let pg: PGlite;
beforeAll(async () => { pg = await testDb(); });
const left = async (u: string, b: string) =>
  (await db.one<{ remaining: number }>(sql`select remaining from credit_balance(${u}::uuid) where bucket = ${b}`))!.remaining;

it("charges once per key and stops at the allowance", async () => {
  const u = await newUser(pg);
  await charge(u, "emails", "k1", "t");
  await charge(u, "emails", "k1", "t");
  expect(await left(u, "emails")).toBe(2);
  await charge(u, "emails", "k2", "t");
  await charge(u, "emails", "k3", "t");
  await expect(charge(u, "emails", "k4", "t")).rejects.toMatchObject({ code: "out_of_credits", status: 402 });
  expect(await left(u, "emails")).toBe(0);
});

it("refunds at most once, and never without a charge", async () => {
  const u = await newUser(pg);
  await charge(u, "application_packs", "p", "t");
  expect(await refund(u, "p", "closed")).toBe(true);
  expect(await refund(u, "p", "closed")).toBe(false);
  expect(await refund(u, "nope", "closed")).toBe(false);
  expect(await left(u, "application_packs")).toBe(3);
});

it("uses the paid plan's allowance only while the period is current", async () => {
  const u = await newUser(pg);
  await db.all(sql`insert into subscriptions (user_id, plan_id, status, razorpay_subscription_id, current_start, current_end)
    values (${u}, 'pro', 'active', 'sub_1', now() - interval '1 day', now() + interval '29 days')`);
  expect(await left(u, "application_packs")).toBe(30);
  await db.all(sql`update subscriptions set current_end = now() - interval '1 hour' where user_id = ${u}`);
  expect(await left(u, "application_packs")).toBe(3);
});

it("reserves spend, records the real cost, and stops at the budget", async () => {
  const u = await newUser(pg);
  await db.all(sql`update budgets set monthly_limit_micros = 100000 where user_id = ${u}`);
  const o = { userId: u, provider: "hunter", operation: "find", costMicros: 60000 };
  expect(await metered(o, async () => ({ value: 1 }))).toBe(1);
  let called = false;
  await expect(metered(o, async () => { called = true; return { value: 1 }; })).rejects.toMatchObject({ code: "budget_reached" });
  expect(called).toBe(false);
});

it("doesn't bill the user for a failed call", async () => {
  const u = await newUser(pg);
  await expect(metered({ userId: u, provider: "hunter", operation: "find" }, async () => { throw new Error("down"); })).rejects.toThrow("down");
  expect(await db.one(sql`select status, cost_micros::int as c, error from provider_usage where user_id = ${u}`)).toEqual({ status: "failed", c: 0, error: "down" });
});

it("respects an administrator switching a provider off", async () => {
  await db.all(sql`update provider_configs set enabled = false where id = 'snov'`);
  await expect(metered({ userId: null, provider: "snov", operation: "x" }, async () => ({ value: 1 }))).rejects.toMatchObject({ code: "provider_disabled" });
});

it("rate limits by window", async () => {
  const r = [];
  for (let i = 0; i < 4; i++) r.push(await rateLimited("k", 3600, 3));
  expect(r).toEqual([false, false, false, true]);
});

it("binds ciphertext to its context and hashes JSON independent of key order", () => {
  const c = encrypt("secret", "user:1");
  expect(decrypt(c, "user:1")).toBe("secret");
  expect(() => decrypt(c, "user:2")).toThrow();
  expect(hashJson({ a: 1, b: { c: 2, d: 3 } })).toBe(hashJson({ b: { d: 3, c: 2 }, a: 1 }));
});
