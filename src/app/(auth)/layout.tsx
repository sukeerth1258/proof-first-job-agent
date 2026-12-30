import Link from "next/link";
import type { ReactNode } from "react";
import { Backdrop } from "@/components/backdrop";
import { SealMark } from "@/components/seal";
import { ThemeSwitch } from "@/components/theme";

export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="relative isolate grid min-h-dvh grid-rows-[auto_1fr_auto] px-5 sm:px-10 lg:px-16">
      <Backdrop fixed="research" />
      <header className="flex items-center justify-between py-5"><Link href="/" className="flex items-center gap-2.5 font-display text-xl"><SealMark size={34} />Proof First</Link><ThemeSwitch /></header>
      <main className="grid items-center gap-x-16 gap-y-10 py-8 lg:grid-cols-[minmax(0,27rem)_1fr]">
        <div>{children}</div>
        <aside className="glass fold max-w-[30rem] justify-self-end p-7 max-lg:hidden lg:mt-[24vh] lg:p-9"><p className="display-2">Nothing leaves without your seal.</p><p className="mt-4 text-soft">Every application and every email waits for you to read it and approve it. You can take an approval back, too.</p></aside>
      </main>
      <footer className="small flex gap-5 py-5 text-soft"><Link href="/privacy" className="link">Privacy</Link><Link href="/terms" className="link">Terms</Link></footer>
    </div>
  );
}
