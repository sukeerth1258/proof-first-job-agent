import { Captcha } from "@/components/captcha";
import { forgot } from "../actions";
import { AuthForm } from "../form";

export const metadata = { title: "Forgot your password" };
export default function Forgot() { return <AuthForm kind="forgot" action={forgot}><Captcha /></AuthForm>; }
