import type { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";
import { asUser, db, transaction } from "@/server/db";
import { sql } from "@/server/sql";
import { newUser, testDb } from "../support/pg";

let pg: PGlite, a: string, b: string;
beforeAll(async () => {
  pg = await testDb();
  a = await newUser(pg);
  b = await newUser(pg);
});

describe("row level security", () => {
  it("creates the account rows for a new sign-up", async () => {
    const r = await asUser(a, (t) => t.one(sql`select p.full_name, b.monthly_limit_micros::int as m from profiles p join budgets b using (user_id)`));
    expect(r).toMatchObject({ full_name: "Asha Rao", m: 2000000 });
  });

  it("hides every user-owned table from other users", async () => {
    const claim = await asUser(a, (t) => t.one<{ id: string }>(sql`insert into claims (user_id, kind, title) values (${a}, 'skill', 'TypeScript') returning id`));
    expect(await asUser(b, (t) => t.all(sql`select * from claims`))).toHaveLength(0);
    expect(await asUser(b, (t) => t.all(sql`update claims set title = 'x' where id = ${claim!.id} returning id`))).toHaveLength(0);
    expect(await asUser(b, (t) => t.all(sql`delete from claims where id = ${claim!.id} returning id`))).toHaveLength(0);
    await expect(asUser(b, (t) => t.all(sql`insert into claims (user_id, kind, title) values (${a}, 'skill', 'x')`))).rejects.toThrow(/row-level security/);
    await expect(asUser(b, (t) => t.all(sql`insert into evidence (user_id, claim_id, type, title, note) values (${b}, ${claim!.id}, 'note', 'x', 'x')`))).rejects.toThrow(/does not belong/);
  });

  it("has RLS on for every table, and every user_id table has a policy", async () => {
    const off = await db.all(sql`select relname from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' and not relrowsecurity`);
    expect(off).toEqual([]);
    const readable = await db.all<{ t: string }>(sql`
      select c.table_name as t from information_schema.columns c
      where c.table_schema = 'public' and c.column_name = 'user_id'
        and has_table_privilege('app_user', format('public.%I', c.table_name), 'select')
        and not exists (select 1 from pg_policies p where p.tablename = c.table_name and p.qual like '%user_id%')`);
    expect(readable).toEqual([]);
  });

  it("gives the public API roles no table or function access", async () => {
    const t = await db.all(sql`select relname from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r'
      and (has_table_privilege('anon', oid, 'select,insert,update,delete') or has_table_privilege('authenticated', oid, 'select,insert,update,delete'))`);
    expect(t).toEqual([]);
    const f = await db.all(sql`select proname from pg_proc where pronamespace = 'public'::regnamespace
      and (has_function_privilege('anon', oid, 'execute') or has_function_privilege('authenticated', oid, 'execute'))`);
    expect(f).toEqual([]);
  });

  it.each([
    ["role", sql`update users set role = 'admin'`],
    ["credits", sql`insert into credit_log (user_id, bucket, delta, kind, reason, idempotency_key) values (current_user_id(), 'emails', 99, 'grant', 'x', 'x')`],
    ["budget", sql`update budgets set monthly_limit_micros = 1`],
    ["github proof", sql`update profiles set github_verified_at = now()`],
    ["audit log", sql`select * from audit_log`],
    ["employer keys", sql`select * from employer_api_credentials`],
    ["credit function", sql`select refund_credit(current_user_id(), 'x', 'x')`],
    ["submissions", sql`update application_submissions set status = 'confirmed'`],
  ])("stops a user changing or reading %s", async (_n, q) => {
    await expect(asUser(a, (t) => t.all(q))).rejects.toThrow(/permission denied/);
  });

  it("does not let a user mark their own claim verified", async () => {
    await expect(asUser(a, (t) => t.all(sql`update claims set status = 'verified', user_confirmed_at = now()`))).rejects.toThrow(/verified by evidence/);
  });

  it("does not leak the user between transactions", async () => {
    await asUser(a, (t) => t.all(sql`select 1`));
    expect(await db.one(sql`select current_user_id() as u`)).toEqual({ u: null });
  });
});

describe("database guards", () => {
  it("refuses 'submitted' without a confirmed submission", async () => {
    const job = await db.one<{ id: string }>(sql`insert into jobs (source_id, external_id, company_name, title, url, apply_url, dedupe_key)
      values ('greenhouse', 'x1', 'Acme', 'Engineer', 'https://a', 'https://a', 'k') returning id`);
    const app = await db.one<{ id: string }>(sql`insert into applications (user_id, job_id) values (${a}, ${job!.id}) returning id`);
    await expect(db.all(sql`update applications set status = 'submitted' where id = ${app!.id}`)).rejects.toThrow(/no confirmed submission/);
    await expect(db.all(sql`insert into applications (user_id, job_id, status) values (${b}, ${job!.id}, 'submitted')`)).rejects.toThrow(/cannot be created/);
  });
  it("keeps the audit log append-only", async () => {
    await db.all(sql`insert into audit_log (actor, action) values ('system', 'test')`);
    await expect(db.all(sql`delete from audit_log`)).rejects.toThrow(/append-only/);
    await expect(db.all(sql`update audit_log set action = 'y'`)).rejects.toThrow(/append-only/);
  });
  it("refuses an email status that no check produced", async () => {
    await expect(transaction(async (t) => {
      const c = await t.one<{ id: string }>(sql`insert into companies (name, normalized_name) values ('Acme', 'acme') returning id`);
      const k = await t.one<{ id: string }>(sql`insert into contacts (user_id, company_id, full_name) values (${a}, ${c!.id}, 'Jo') returning id`);
      await t.all(sql`insert into contact_emails (user_id, contact_id, email, origin, method, status) values (${a}, ${k!.id}, 'jo@acme.test', 'inferred', 'pattern', 'valid')`);
    })).rejects.toThrow(/contact_emails_checked/);
  });
});
