import { redirect } from "next/navigation";
import { Captcha } from "@/components/captcha";
import { viewer } from "@/server/auth";
import { signUp } from "../actions";
import { AuthForm } from "../form";

export const metadata = { title: "Create an account" };
export default async function SignUp() { if (await viewer()) redirect("/dashboard"); return <AuthForm kind="up" action={signUp}><Captcha /></AuthForm>; }
