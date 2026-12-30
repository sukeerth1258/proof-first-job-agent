"use client";
import { Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { SheetButton } from "@/components/dialog";
import { useAct } from "@/components/toast";
import { ButtonLink } from "@/components/ui";
import { rpc } from "@/lib/rpc";

export interface Choice { id: string; title: string; company: string; another: boolean }
export function AddInterview({ choices, solid }: { choices: Choice[]; solid?: boolean }) {
  const { act, busy } = useAct(), router = useRouter();
  return (
    <SheetButton label="Add an interview" tone={solid ? "solid" : "soft"} icon={<Plus size={17} />} title="Which application is it for?" lead="You can add the date and place on the next page.">
      {(close) => choices.length ? <ul className="grid gap-2">{choices.map((c) => (
        <li key={c.id}><button type="button" disabled={busy} onClick={() => void act(() => rpc("interviews.start", { applicationId: c.id }), { stay: true, done: "Interview added", then: (id) => { close(); router.push(`/interviews/${id}`); } })} className="w-full rounded-[14px_14px_14px_4px] border border-line px-4 py-3 text-left transition-colors hover:border-current disabled:opacity-50">
          <span className="block font-semibold [overflow-wrap:anywhere]">{c.title}</span><span className="small text-soft">{c.company}{c.another && ", another round"}</span></button></li>
      ))}</ul> : <div className="grid gap-4"><p>You need an application first, so we know which job to prepare you for.</p><div><ButtonLink href="/tracker" size="sm">See your applications</ButtonLink></div></div>}
    </SheetButton>
  );
}
