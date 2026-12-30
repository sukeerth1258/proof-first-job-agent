"use client";
import { RefreshCw } from "lucide-react";
import { useEffect } from "react";
import { Button, ButtonLink } from "./ui";

/** What people see when a page breaks. In production Next.js gives the browser a reference, never the details. */
export function Problem({ error, retry, home = "/dashboard" }: { error: Error & { digest?: string }; retry: () => void; home?: string }) {
  useEffect(() => { console.error(error); }, [error]);
  return (
    <div className="grid max-w-[56ch] gap-5 py-10" role="alert">
      <h1 className="display-2">This page didn’t load.</h1>
      <p className="text-soft">Your data is safe, and nothing was sent. Try again. If it keeps happening, contact support{error.digest && <> and quote <span className="tnum font-semibold text-ink">{error.digest}</span></>}.</p>
      <div className="flex flex-wrap gap-2.5"><Button tone="solid" icon={<RefreshCw size={18} />} onClick={retry}>Try again</Button><ButtonLink href={home} tone="quiet">Go back to the start</ButtonLink></div>
    </div>
  );
}
