"use client";
import { Copy, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { SheetButton } from "@/components/dialog";
import { Hold } from "@/components/hold";
import { useAct } from "@/components/toast";
import { Button, Field, Input, Note } from "@/components/ui";
import { rpc } from "@/lib/rpc";

export function DisconnectGmail() {
  const { act } = useAct();
  return <SheetButton label="Disconnect Gmail" size="sm" title="Disconnect Gmail?" lead="Emails you’ve approved but that haven’t left yet won’t be sent. Drafts and history stay.">{(close) => <Hold alarm label="Hold to disconnect" ask="Disconnect Gmail from this account?" yes="Disconnect" onConfirm={() => act(() => rpc("gmail.disconnect", {}).then(() => true), { done: "Gmail is disconnected", then: close })} />}</SheetButton>;
}
export function Pair({ paired }: { paired: boolean }) {
  const { act, busy } = useAct(), [code, setCode] = useState<string | null>(null);
  const copy = () => act(() => navigator.clipboard.writeText(code!), { done: "Code copied", stay: true });
  return (
    <div className="grid gap-4">
      {code && <Note tone="gold" role="status"><p className="font-semibold">Paste this into the helper now</p><p className="small mt-0.5">It lets the helper see your approved applications, so keep it to yourself. We won’t show it again.</p><div className="mt-3 flex flex-wrap items-center gap-2"><Input readOnly aria-label="Connection code" value={code} onFocus={(e) => e.target.select()} className="max-w-sm font-mono" /><Button size="sm" icon={<Copy size={16} />} onClick={() => void copy()}>Copy</Button></div></Note>}
      <div className="flex flex-wrap gap-2"><Button busy={busy} onClick={() => void act(() => rpc("extension.pair", {}), { done: "New code ready", then: (r) => setCode(r.token) })}>{paired || code ? "Make a new code" : "Make a code"}</Button>
        {(paired || code) && <Button tone="quiet" disabled={busy} onClick={() => void act(() => rpc("extension.revoke", {}), { done: "The helper is disconnected", then: () => setCode(null) })}>Disconnect the helper</Button>}</div>
      {paired && !code && <p className="small text-soft">A new code replaces the old one.</p>}
    </div>
  );
}
export function StopSwitch({ on }: { on: boolean }) {
  const { act, busy } = useAct();
  return <Button tone={on ? "solid" : "alarm"} busy={busy} onClick={() => void act(() => rpc("stop.set", { on: !on }), { done: () => (on ? "Turned back on" : { title: "Everything is paused", detail: "Nothing will be sent or submitted until you turn it back on." }) })}>{on ? "Turn back on" : "Stop everything"}</Button>;
}
export function DeleteAccount() {
  const { act } = useAct(), router = useRouter(), [word, setWord] = useState("");
  return (
    <SheetButton label="Delete my account" tone="alarm" icon={<Trash2 size={17} />} title="Delete your account for good?" lead="This can’t be undone, by you or by us. Download your data first if you might want it.">
      {() => <div className="grid gap-6"><Field id="sure" label="Type DELETE to go on"><Input id="sure" autoComplete="off" value={word} onChange={(e) => setWord(e.target.value)} /></Field>
        <Hold alarm disabled={word !== "DELETE"} label="Hold to delete my account" ask="Delete your account and everything in it?" yes="Delete it all" done="Deleted" onConfirm={() => act(async () => { await rpc("account.delete", { confirm: "DELETE" }); return true; }, { working: "Deleting everything", done: "Your account is gone", stay: true, then: () => router.replace("/") })} /></div>}
    </SheetButton>
  );
}
