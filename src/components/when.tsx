"use client";
import { useSyncExternalStore } from "react";
import { formatDate, type DateStyle } from "@/lib/format";

const never = () => () => {};
/** Dates in the reader's own time zone. The server doesn't know it, so the first paint uses UTC. */
export function When({ at, as = "ago", className }: { at: string | null | undefined; as?: DateStyle; className?: string }) {
  const here = useSyncExternalStore(never, () => true, () => false);
  if (!at) return null;
  return <time dateTime={at} title={here ? formatDate(at, "time") : undefined} className={className} suppressHydrationWarning>{formatDate(at, as, here ? {} : { timeZone: "UTC" })}</time>;
}
