import { redirect } from "next/navigation";
import { Captcha } from "@/components/captcha";
import { internalPath } from "@/lib/paths";
import { viewer } from "@/server/auth";
import { signIn } from "../actions";
import { AuthForm } from "../form";

export const metadata = { title: "Sign in" };
export default async function SignIn({ searchParams }: PageProps<"/sign-in">) {
  const q = await searchParams, next = internalPath(typeof q.next === "string" ? q.next : null);
  if (await viewer()) redirect(next);
  return <AuthForm kind="in" action={signIn} next={next} notice={q.problem === "link" ? "That link has expired or was already used. Sign in, or ask for a new one." : typeof q.next === "string" ? "Sign in to carry on." : undefined}><Captcha /></AuthForm>;
}
