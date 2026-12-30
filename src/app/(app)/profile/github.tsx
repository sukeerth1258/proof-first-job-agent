"use client";
import { Copy, Download } from "lucide-react";
import { useState } from "react";
import { SealMark } from "@/components/seal";
import { useAct } from "@/components/toast";
import { Button, Heading } from "@/components/ui";
import { When } from "@/components/when";
import { plural } from "@/lib/format";
import { rpc } from "@/lib/rpc";

/** Proves a GitHub account is theirs with a short code in the public bio, then reads its public projects. */
export function Github({ url, verifiedAt }: { url: string | null; verifiedAt: string | null }) {
  const { act, busy } = useAct(), [code, setCode] = useState<string | null>(null);
  const bring = () => void act(() => rpc("github.import", {}), { working: "Reading your public repositories", done: (r) => (r.added ? { title: `${plural(r.added, "project")} added`, detail: "Check them in your proof vault. They aren’t used until you confirm them.", action: { label: "Open the proof vault", href: "/proof" } } : r.found ? "Nothing new since last time" : "That account has no public repositories of its own") });
  return (
    <>
      <Heading>GitHub</Heading>
      {!url ? <p className="text-soft">Add your GitHub address to your details, then come back here to bring in your projects.</p> : (
        <div className="grid gap-4">
          <p className="break-all">{url.replace(/^https?:\/\//, "")}</p>
          {verifiedAt ? <p className="flex items-center gap-2.5"><SealMark size={24} /><span>Yours, checked <When at={verifiedAt} /></span></p> : code ? (
            <div className="grid gap-3"><p>Put this code anywhere in your GitHub bio, save it, then press Check. You can take it out afterwards.</p><p className="flex flex-wrap items-center gap-2"><code className="rounded-lg bg-wash px-3 py-1.5 font-sans font-semibold">{code}</code><Button size="sm" tone="quiet" icon={<Copy size={16} />} onClick={() => void act(() => navigator.clipboard.writeText(code).then(() => null), { done: "Copied", stay: true })}>Copy</Button></p><div><Button busy={busy} onClick={() => void act(() => rpc("github.finish", {}), { working: "Reading your GitHub bio", done: "That account is yours", then: () => setCode(null) })}>Check</Button></div></div>
          ) : <div className="grid gap-3"><p className="text-soft">Show it’s your account and projects from it count as verified proof.</p><div><Button busy={busy} onClick={() => void act(() => rpc("github.start", {}), { stay: true, then: (r) => setCode(r.code) })}>Prove it’s mine</Button></div></div>}
          <div><Button tone="quiet" className="-ml-5" icon={<Download size={18} />} busy={busy} onClick={bring}>Bring in my projects</Button></div>
        </div>
      )}
    </>
  );
}
