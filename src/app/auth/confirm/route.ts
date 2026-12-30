import type { EmailOtpType } from "@supabase/supabase-js";
import { internalPath } from "@/lib/paths";
import { supabase } from "@/server/auth";
import { env } from "@/server/env";

/** Where links in sign-up and password emails land. */
export async function GET(req: Request) {
  const q = new URL(req.url).searchParams, auth = (await supabase()).auth;
  const code = q.get("code"), hash = q.get("token_hash"), type = q.get("type") as EmailOtpType | null;
  const { error } = code ? await auth.exchangeCodeForSession(code) : hash && type ? await auth.verifyOtp({ token_hash: hash, type }) : { error: new Error("missing") };
  const next = type === "recovery" ? "/reset-password" : internalPath(q.get("next"), "/welcome");
  return Response.redirect(new URL(error ? "/sign-in?problem=link" : next, env().APP_URL), 303);
}
