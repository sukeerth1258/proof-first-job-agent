"use client";
import { usePathname, useRouter } from "next/navigation";
import { useEffect } from "react";
import { useToast } from "./toast";

/** Says what happened on the site someone has just come back from, once, then tidies the address. */
export function Arrived({ code, say }: { code?: string; say: Record<string, string> }) {
  const { put } = useToast(), router = useRouter(), path = usePathname(), title = code ? say[code] : undefined;
  useEffect(() => {
    if (!title) return;
    put({ id: -1, state: "done", title });
    router.replace(path + location.hash, { scroll: false });
  }, [title, put, router, path]);
  return null;
}
