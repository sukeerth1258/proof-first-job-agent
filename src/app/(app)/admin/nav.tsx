"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cx } from "@/lib/format";

const PAGES = [["", "Overview"], ["/people", "People"], ["/money", "Plans and payments"], ["/sources", "Job sources"], ["/providers", "Providers"], ["/logs", "Logs"], ["/settings", "Settings"]] as const;
export function AdminNav() {
  const path = usePathname();
  return <nav aria-label="Administration" className="scroll-quiet mb-9 -mx-4 overflow-x-auto border-b px-4 sm:mx-0 sm:px-0 lg:w-[62vw]"><ul className="flex gap-7">{PAGES.map(([p, name]) => { const on = path === `/admin${p}`; return <li key={p}><Link href={`/admin${p}`} aria-current={on ? "page" : undefined} className={cx("-mb-px block border-b-2 py-3 whitespace-nowrap", on ? "border-gold font-semibold" : "border-transparent text-soft hover:text-ink")}>{name}</Link></li>; })}</ul></nav>;
}
