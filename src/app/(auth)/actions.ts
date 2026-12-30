"use server";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { internalPath } from "@/lib/paths";
import { supabase, viewer } from "@/server/auth";
import { sha256 } from "@/server/crypto";
import { env } from "@/server/env";
import { logError, rateLimited } from "@/server/ops";
import { getProfile } from "@/server/services/profile";

export interface AuthState { error?: string; sent?: string; email?: string }
const email = z.email("That email address doesn't look right.").max(254).transform((e) => e.toLowerCase());
const password = z.string().min(10, "Use at least 10 characters.").max(200, "That password is too long.");
const problem = (e: z.ZodError) => e.issues[0]!.message;
const captcha = (f: FormData) => (f.get("cf-turnstile-response") ? { captchaToken: String(f.get("cf-turnstile-response")) } : {});

/** Slows down guessing, by address on the network and by account. */
async function tooMany(what: string, account: string) {
  const h = await headers(), ip = h.get("x-real-ip") ?? h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
  const [a, b] = await Promise.all([rateLimited(`auth:${what}:ip:${sha256(ip)}`, 900, 30), rateLimited(`auth:${what}:to:${sha256(account)}`, 900, 10)]);
  return a || b;
}
const SLOW = "Too many attempts. Wait 15 minutes, then try again.";
async function explain(e: { code?: string; message: string }): Promise<string> {
  switch (e.code) {
    case "invalid_credentials": return "That email and password don't match.";
    case "email_not_confirmed": return "Confirm your email address first. The link is in the message we sent when you signed up.";
    case "user_already_exists": case "email_exists": return "You can't sign up with that address. If you already have an account, sign in instead.";
    case "weak_password": return "That password is too easy to guess. Try a longer one.";
    case "same_password": return "That's already your password. Pick a different one.";
    case "over_email_send_rate_limit": case "over_request_rate_limit": return SLOW;
    case "captcha_failed": return "The check that you're a person didn't pass. Try again.";
    case "signup_disabled": return "New accounts are closed at the moment.";
    case "email_address_invalid": return "That email address can't be used. Try another.";
  }
  await logError("auth", new Error(`${e.code ?? "unknown"}: ${e.message}`));
  return "That didn't work. Try again in a minute.";
}

export async function signIn(_: AuthState, f: FormData): Promise<AuthState> {
  const i = z.object({ email, password: z.string().min(1, "Enter your password.") }).safeParse(Object.fromEntries(f));
  if (!i.success) return { error: problem(i.error), email: String(f.get("email") ?? "") };
  if (await tooMany("in", i.data.email)) return { error: SLOW, email: i.data.email };
  const { data, error } = await (await supabase()).auth.signInWithPassword({ ...i.data, options: captcha(f) });
  if (error) return { error: await explain(error), email: i.data.email };
  // On a new device, start with the theme they chose elsewhere.
  const jar = await cookies();
  if (!jar.get("theme")) await getProfile(data.user.id).then(({ profile }) => jar.set("theme", profile.theme, { path: "/", maxAge: 31_536_000, sameSite: "lax", secure: env().APP_URL.startsWith("https://") }), () => {});
  redirect(internalPath(String(f.get("next") ?? "")));
}
export async function signUp(_: AuthState, f: FormData): Promise<AuthState> {
  const i = z.object({ name: z.string().trim().min(1, "Enter your name.").max(200), email, password }).safeParse(Object.fromEntries(f));
  if (!i.success) return { error: problem(i.error), email: String(f.get("email") ?? "") };
  if (await tooMany("up", i.data.email)) return { error: SLOW, email: i.data.email };
  const { data, error } = await (await supabase()).auth.signUp({ email: i.data.email, password: i.data.password, options: { data: { full_name: i.data.name }, emailRedirectTo: `${env().APP_URL}/auth/confirm?next=/welcome`, ...captcha(f) } });
  if (error) return { error: await explain(error), email: i.data.email };
  if (data.session) redirect("/welcome");
  return { sent: i.data.email };
}
export async function forgot(_: AuthState, f: FormData): Promise<AuthState> {
  const i = email.safeParse(f.get("email"));
  if (!i.success) return { error: problem(i.error) };
  if (await tooMany("forgot", i.data)) return { error: SLOW, email: i.data };
  const { error } = await (await supabase()).auth.resetPasswordForEmail(i.data, { redirectTo: `${env().APP_URL}/auth/confirm?next=/reset-password`, ...captcha(f) });
  if (error) return { error: await explain(error), email: i.data };
  return { sent: i.data };
}
export async function resetPassword(_: AuthState, f: FormData): Promise<AuthState> {
  const v = await viewer();
  if (!v) redirect("/forgot-password");
  const i = password.safeParse(f.get("password"));
  if (!i.success) return { error: problem(i.error) };
  if (await tooMany("reset", v.userId)) return { error: SLOW };
  const auth = (await supabase()).auth, { error } = await auth.updateUser({ password: i.data });
  if (error) return { error: await explain(error) };
  // Anyone else signed in with the old password is signed out.
  await auth.signOut({ scope: "others" });
  redirect("/dashboard");
}
export async function signOut() {
  await (await supabase()).auth.signOut({ scope: "local" });
  redirect("/");
}
