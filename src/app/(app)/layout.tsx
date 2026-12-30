import type { ReactNode } from "react";
import { Shell } from "@/components/shell";
import { requireViewer } from "@/server/auth";
import { frame } from "@/server/services/account";

export default async function AppLayout({ children }: { children: ReactNode }) {
  const v = await requireViewer(), f = await frame(v.userId);
  return <Shell data={{ ...f, email: v.email, admin: v.role === "admin" }}>{children}</Shell>;
}
