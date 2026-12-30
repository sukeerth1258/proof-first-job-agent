import { requireAdmin } from "@/server/auth";
import { AdminNav } from "./nav";

export default async function AdminLayout({ children }: LayoutProps<"/admin">) {
  await requireAdmin();
  return <><AdminNav />{children}</>;
}
