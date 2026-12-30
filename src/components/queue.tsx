import Link from "next/link";
import type { ReactNode } from "react";
import { cx } from "@/lib/format";

export interface Waiting { id: string; href: string; title: string; sub: string; icon: ReactNode; about?: string }
/** What's waiting, beside the one being looked at. A strip along the top on small screens. */
export function Queue({ label, items, current }: { label: string; items: Waiting[]; current: string }) {
  return (
    <nav aria-label={label} className="min-w-0 xl:sticky xl:top-28">
      <ol className="scroll-quiet flex gap-2 max-xl:-mx-4 max-xl:overflow-x-auto max-xl:px-4 max-xl:py-1 sm:max-xl:mx-0 sm:max-xl:px-0 xl:grid xl:max-h-[calc(100dvh-10rem)] xl:gap-0 xl:overflow-y-auto">{items.map((i) => { const on = i.id === current; return (
        <li key={i.id} className="max-xl:shrink-0 xl:border-t xl:last:border-b">
          <Link href={i.href} scroll={false} aria-current={on ? "true" : undefined} className={cx("grid grid-cols-[1.4rem_minmax(0,1fr)] gap-x-3 transition-colors max-xl:max-w-[15rem] max-xl:rounded-[18px_18px_18px_5px] max-xl:border max-xl:px-4 max-xl:py-3 xl:relative xl:py-4 xl:pr-3 xl:pl-4", on ? "bg-glass-strong max-xl:border-current" : "text-soft hover:text-ink max-xl:border-line")}>
            {on && <span aria-hidden="true" className="absolute inset-y-0 left-0 w-1 bg-accent max-xl:hidden" />}
            <span className="mt-1" aria-hidden="true">{i.icon}</span>
            <span className="min-w-0"><span className={cx("block leading-snug max-xl:truncate", on && "font-semibold")}>{i.title}</span><span className="small block max-xl:truncate">{i.sub}</span>{i.about && <span className="small block max-xl:hidden">{i.about}</span>}</span>
          </Link>
        </li>
      ); })}</ol>
    </nav>
  );
}
