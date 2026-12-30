import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import postgres from "postgres";
import { databaseSsl } from "../src/lib/database-url";

/**
 * Applies supabase/migrations in order, each in its own transaction. Uses the
 * Supabase CLI's own bookkeeping table, so `supabase db push` and this agree.
 */
export async function migrate(url: string): Promise<string[]> {
  const sql = postgres(url, { ...databaseSsl(url), max: 1, prepare: false, onnotice: () => {} }), dir = path.resolve("supabase/migrations"), done: string[] = [];
  try {
    await sql.unsafe("create schema if not exists supabase_migrations; create table if not exists supabase_migrations.schema_migrations (version text not null primary key, statements text[], name text)");
    await sql`select pg_advisory_lock(727201)`;
    const have = new Set((await sql<{ version: string }[]>`select version from supabase_migrations.schema_migrations`).map((r) => r.version));
    for (const file of readdirSync(dir).filter((f) => f.endsWith(".sql")).sort()) {
      const [, version, name] = file.match(/^(\d+)_(.+)\.sql$/)!;
      if (have.has(version!)) continue;
      const text = readFileSync(path.join(dir, file), "utf8");
      await sql.begin(async (t) => { await t.unsafe(text); await t`insert into supabase_migrations.schema_migrations (version, name, statements) values (${version!}, ${name!}, ${[text]})`; });
      done.push(file);
    }
    return done;
  } finally { await sql.end(); }
}
if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  if (!process.env.DATABASE_URL) throw new Error("Set DATABASE_URL first. See ENVIRONMENT_SETUP.md.");
  console.log(`Applied: ${(await migrate(process.env.DATABASE_URL)).join(", ") || "nothing new"}`);
}
