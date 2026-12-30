import Link from "next/link";
import type { ReactNode } from "react";
import { Backdrop } from "./backdrop";
import { SealMark } from "./seal";

/** Pages that are only words: the privacy notice, the terms, and short messages. */
export function Plain({ title, children }: { title: string; children: ReactNode }) {
  return <div className="relative isolate min-h-dvh px-5 pb-20 sm:px-10 lg:px-16"><Backdrop fixed="discover" /><header className="py-5"><Link href="/" className="inline-flex items-center gap-2.5 font-display text-xl"><SealMark size={34} />Proof First</Link></header><main className="grid gap-8 pt-8"><h1 className="display-1 max-w-[16ch]">{title}</h1><div className="grid max-w-[66ch] gap-4 [&_h2]:title [&_h2]:mt-5 [&_ul]:list-disc [&_ul]:space-y-1.5 [&_ul]:pl-5">{children}</div></main></div>;
}
