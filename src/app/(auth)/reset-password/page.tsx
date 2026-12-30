import { requireViewer } from "@/server/auth";
import { resetPassword } from "../actions";
import { AuthForm } from "../form";

export const metadata = { title: "Choose a new password" };
export default async function Reset() { await requireViewer(); return <AuthForm kind="reset" action={resetPassword} />; }
