"use client";
import Link from "next/link";
import { useActionState, type ReactNode } from "react";
import { Button, Field, Input, Note } from "@/components/ui";
import type { AuthState } from "./actions";

const COPY = {
  in: { title: "Welcome back.", button: "Sign in", working: "Signing in" },
  up: { title: "Start with what you can prove.", button: "Create account", working: "Creating your account" },
  forgot: { title: "Get back in.", button: "Send me a link", working: "Sending" },
  reset: { title: "Pick a new password.", button: "Save password", working: "Saving" },
};
export function AuthForm({ kind, action, next, notice, children }: { kind: keyof typeof COPY; action: (s: AuthState, f: FormData) => Promise<AuthState>; next?: string; notice?: string; children?: ReactNode }) {
  const [state, run, busy] = useActionState(action, {}), c = COPY[kind];
  if (state.sent) return (
    <div className="grid gap-4" role="status"><h1 className="display-2">Check your email.</h1><p>{kind === "up" ? <>We sent a link to <strong>{state.sent}</strong>. Open it to finish signing up.</> : <>If there’s an account for <strong>{state.sent}</strong>, a link to choose a new password is on its way.</>}</p><p className="text-soft">Nothing after a few minutes? Look in your spam folder, or <Link href={kind === "up" ? "/sign-up" : "/forgot-password"} className="link">try again</Link>.</p></div>
  );
  return (
    <form action={run} className="grid gap-5" noValidate>
      <h1 className="display-2 mb-2">{c.title}</h1>
      {notice && !state.error && <Note tone="gold" role="status">{notice}</Note>}
      {state.error && <Note tone="alarm" role="alert">{state.error}</Note>}
      {next && <input type="hidden" name="next" value={next} />}
      {kind === "up" && <Field id="name" label="Your name"><Input id="name" name="name" autoComplete="name" required maxLength={200} /></Field>}
      {kind !== "reset" && <Field id="email" label="Email"><Input id="email" name="email" type="email" autoComplete="email" inputMode="email" required defaultValue={state.email} /></Field>}
      {kind !== "forgot" && <Field id="password" label={kind === "reset" ? "New password" : "Password"} hint={kind === "in" ? undefined : "At least 10 characters."}><Input id="password" name="password" type="password" autoComplete={kind === "in" ? "current-password" : "new-password"} required minLength={kind === "in" ? 1 : 10} aria-describedby={kind === "in" ? undefined : "password-hint"} /></Field>}
      {children}
      <Button type="submit" tone="solid" busy={busy} className="justify-self-start">{busy ? c.working : c.button}</Button>
      {kind === "in" && <p className="text-soft"><Link href="/forgot-password" className="link">Forgot your password?</Link> New here? <Link href="/sign-up" className="link">Create an account</Link>.</p>}
      {kind === "up" && <p className="text-soft">Already have an account? <Link href="/sign-in" className="link">Sign in</Link>. By signing up you agree to the <Link href="/terms" className="link">terms</Link> and <Link href="/privacy" className="link">privacy notice</Link>.</p>}
      {kind === "forgot" && <p className="text-soft"><Link href="/sign-in" className="link">Back to signing in</Link></p>}
    </form>
  );
}
