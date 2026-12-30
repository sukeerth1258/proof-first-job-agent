"use client";
import { useActionState } from "react";
import { Working } from "@/components/seal";
import { Button, Note } from "@/components/ui";
import { stopEmails } from "./actions";

/** An ordinary form, so the button works with scripts switched off too. The token goes in a field: a bound argument leaves the reply hanging without scripts. */
export function Stop({ token }: { token: string }) {
  const [state, go, busy] = useActionState(stopEmails, null);
  if (state?.ok) return <Note tone="gold" role="status"><p className="font-semibold">Done.</p><p>Nobody using this site can email this address again.</p></Note>;
  return <form action={go} className="grid gap-4"><input type="hidden" name="token" value={token} />{state && <Note tone="alarm" role="alert">That didn’t work. Wait a minute, then try once more.</Note>}<div><Button type="submit" tone="solid" disabled={busy} icon={busy ? <Working /> : undefined}>Stop all emails to me</Button></div></form>;
}
