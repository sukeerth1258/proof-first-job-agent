import "server-only";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { cache } from "react";
import { db } from "./db";
import { env } from "./env";
import { sql } from "./sql";

export interface Viewer { userId: string; email: string; role: "user" | "admin"; status: "active" | "suspended" }

export const supabase = cache(async () => {
  const jar = await cookies();
  return createServerClient(env().NEXT_PUBLIC_SUPABASE_URL, env().NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, {
    cookies: {
      getAll: () => jar.getAll(),
      setAll: (all) => {
        // Server Components can't set cookies; the proxy refreshes them instead.
        try { all.forEach(({ name, value, options }) => jar.set(name, value, options)); } catch {}
      },
    },
  });
});

/** Asks the auth server who this is. A cookie on its own is never trusted. */
export const viewer = cache(async (): Promise<Viewer | null> => {
  const { data } = await (await supabase()).auth.getUser();
  if (!data.user) return null;
  const u = await db.one<Viewer>(sql`select id as "userId", email, role, status from users where id = ${data.user.id}`);
  return u ?? null;
});

export async function requireViewer(): Promise<Viewer> {
  const v = await viewer();
  if (!v) redirect("/sign-in");
  if (v.status !== "active") redirect("/suspended");
  return v;
}
/** Every admin page calls this itself: a layout isn't run again when someone moves between its pages. */
export async function requireAdmin(): Promise<Viewer> {
  const v = await requireViewer();
  if (v.role !== "admin") notFound();
  return v;
}
export const endSession = async () => { await (await supabase()).auth.signOut({ scope: "local" }); };
