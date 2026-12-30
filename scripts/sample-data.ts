/**
 * Fills the test site's own database with made-up accounts, employers and messages.
 * tests/support/site.mjs runs it. It refuses every other database, because made-up
 * vacancies must never sit beside real ones.
 */
import { db, driver } from "@/server/db";
import { env } from "@/server/env";
import { sql } from "@/server/sql";
import { fillAdminSample, fillSample } from "../tests/support/sample";
import { COPIES, emailOf, SAMPLE_PASSWORD, SAMPLE_USERS, type Account } from "../tests/support/accounts";

const here = (u: string) => ["127.0.0.1", "localhost", "[::1]"].includes(new URL(u).hostname);
if (process.env.TEST_SITE !== "1" || !here(env().DATABASE_URL) || !here(env().NEXT_PUBLIC_SUPABASE_URL)) throw new Error("Sample data only goes into the test site. Start it with: npm run test:site");
if (await db.one(sql`select 1 from users limit 1`)) throw new Error("This database already has accounts in it, so it's been left alone.");
const names = [...(Object.keys(SAMPLE_USERS) as (keyof typeof SAMPLE_USERS)[]), ...COPIES], ids = {} as Record<Account, string>;
for (const k of names) {
  const r = await fetch(`${env().NEXT_PUBLIC_SUPABASE_URL}/auth/v1/signup`, { method: "POST", headers: { apikey: env().NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, "content-type": "application/json" }, body: JSON.stringify({ email: emailOf(k), password: SAMPLE_PASSWORD, data: { full_name: k in SAMPLE_USERS ? SAMPLE_USERS[k as "person"].name : "Meera Sample" } }) });
  if (!r.ok) throw new Error(`Couldn't create ${emailOf(k)}: ${await r.text()}`);
  ids[k] = ((await r.json()) as { user: { id: string } }).user.id;
}
await db.all(sql`update users set role = 'admin' where id = ${ids.admin}`);
await db.all(sql`update users set status = 'suspended' where id = ${ids.suspended}`);
// One after another: they share the same vacancies and companies.
for (const k of ["person", ...COPIES] as const) await fillSample(ids[k]);
await fillAdminSample();
console.log(`Ready. The accounts and their password are in tests/support/accounts.ts:\n${Object.values(SAMPLE_USERS).map((u) => `  ${u.email}  ${u.about}`).join("\n")}`);
await driver().close();
