"use client";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

/** Asks the server again while something is still being worked on. Put it on the page only while that's true. */
export function Poll({ every = 2500, limit = 300_000 }: { every?: number; limit?: number }) {
  const router = useRouter();
  useEffect(() => {
    const started = Date.now();
    const i = setInterval(() => { if (Date.now() - started > limit) clearInterval(i); else if (!document.hidden) router.refresh(); }, every);
    return () => clearInterval(i);
  }, [router, every, limit]);
  return null;
}
/** Counts down to a moment, then asks the server for the page again. Null until the browser has taken over. */
export function useSecondsLeft(until: string | null) {
  const router = useRouter(), [left, setLeft] = useState<number | null>(null);
  useEffect(() => {
    if (!until) return;
    const tick = () => { const s = Math.max(0, Math.ceil((Date.parse(until) - Date.now()) / 1000)); setLeft(s); if (!s) { clearInterval(i); if (counted) router.refresh(); } else counted = true; };
    let counted = false;
    const i = setInterval(tick, 250);
    return () => clearInterval(i);
  }, [until, router]);
  return until ? left : null;
}
/** Asks before leaving with unsaved changes. */
export function useUnsaved(dirty: boolean) {
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    addEventListener("beforeunload", warn);
    return () => removeEventListener("beforeunload", warn);
  }, [dirty]);
}
