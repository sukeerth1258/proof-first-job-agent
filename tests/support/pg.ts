import { readdirSync, readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { iso, setDriver, type Driver } from "@/server/db";

/** The parts of a Supabase database our migrations expect to find. */
export const SUPABASE_SHIM = `
  do $$ begin
    if not exists (select 1 from pg_roles where rolname='anon') then create role anon nologin; end if;
    if not exists (select 1 from pg_roles where rolname='authenticated') then create role authenticated nologin; end if;
    if not exists (select 1 from pg_roles where rolname='service_role') then create role service_role nologin bypassrls; end if;
  end $$;
  create schema if not exists auth;
  create table if not exists auth.users (id uuid primary key default gen_random_uuid(), email text, raw_user_meta_data jsonb default '{}');
  create schema if not exists storage;
  create table if not exists storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
  grant usage on schema public to anon, authenticated;
  alter default privileges in schema public grant all on tables to anon, authenticated;
`;
export const migrations = () =>
  readdirSync("supabase/migrations").filter((f) => f.endsWith(".sql")).sort()
    .map((f) => readFileSync(`supabase/migrations/${f}`, "utf8"));

export async function testDb(): Promise<PGlite> {
  const pg = await PGlite.create({ parsers: { 1114: iso, 1184: iso, 1082: (v) => v, 20: Number, 1700: Number } });
  await pg.exec(SUPABASE_SHIM);
  for (const m of migrations()) await pg.exec(m);
  const d: Driver = {
    query: async (t, p) => (await pg.query(t, p as never[])).rows as never,
    transaction: (fn) => pg.transaction(async (x) => fn(async (t, p) => (await x.query(t, p as never[])).rows as never)) as never,
    close: () => pg.close(),
  };
  setDriver(d);
  return pg;
}

export async function newUser(pg: PGlite, email = `u${Math.random().toString(36).slice(2)}@test.example`, name = "Asha Rao"): Promise<string> {
  const r = await pg.query<{ id: string }>("insert into auth.users (email, raw_user_meta_data) values ($1, $2) returning id", [email, { full_name: name }]);
  return r.rows[0]!.id;
}
