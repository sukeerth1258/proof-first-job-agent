import { db } from "@/server/db";
import { sql } from "@/server/sql";

/** For uptime checks. Says whether the app can reach its database, and nothing else. */
export async function GET() {
  const ok = await db.one(sql`select 1 as ok`).then(() => true, () => false);
  return Response.json({ ok }, { status: ok ? 200 : 503, headers: { "cache-control": "no-store" } });
}
