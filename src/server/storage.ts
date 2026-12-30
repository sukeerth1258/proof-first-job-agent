import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { env } from "./env";

let admin: SupabaseClient | undefined;
/** Uses the secret key. Only for Storage and account deletion. Kept apart from auth.ts so the worker can load it outside Next. */
export const supabaseAdmin = () =>
  (admin ??= createClient(env().NEXT_PUBLIC_SUPABASE_URL, env().SUPABASE_SECRET_KEY, { auth: { persistSession: false, autoRefreshToken: false } }));
