import type { ReactNode } from "react";

/** The main actions for a document, kept in reach at the bottom of the screen. */
export function ActionBar({ children, status }: { children: ReactNode; status?: ReactNode }) {
  return (
    <>
      <div className="h-24 max-md:h-32" aria-hidden="true" />
      <div data-tray className="glass-strong no-print fixed inset-x-3 bottom-[calc(4.9rem+env(safe-area-inset-bottom))] z-40 mx-auto flex max-w-3xl flex-wrap items-center gap-2 rounded-[24px] p-2.5 md:inset-x-6 md:bottom-6">{status && <p className="small min-w-0 flex-1 px-2 text-soft max-md:basis-full" role="status">{status}</p>}{children}</div>
    </>
  );
}
