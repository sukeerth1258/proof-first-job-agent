"use client";
import { Download, Trash2 } from "lucide-react";
import { bytes, plural } from "@/lib/format";
import { rpc } from "@/lib/rpc";
import type { Doc } from "@/server/services/documents";
import { Pick, PickAll, Tray, type Picked } from "./selection";
import { useAct } from "./toast";
import { When } from "./when";
import { Working } from "./seal";

const KIND: Record<string, string> = { resume_upload: "Resume", linkedin_export: "LinkedIn data", evidence: "Evidence", image: "Picture" };
export function DocList({ docs }: { docs: Doc[] }) {
  const { act } = useAct(), item = (d: Doc): Picked => ({ id: d.id, title: d.filename });
  if (!docs.length) return <p className="text-soft">Files you upload are listed here.</p>;
  return (
    <>
      <PickAll items={docs.map(item)} noun="all files" />
      <ul className="mt-2 divide-y">{docs.map((d) => (
        <li key={d.id} className="flex items-start gap-3.5 py-3.5">
          <Pick item={item(d)} className="mt-0.5" />
          <div className="min-w-0 flex-1"><p className="break-words">{d.filename}</p><p className="small text-soft">{KIND[d.kind] ?? "File"}, {bytes(d.size_bytes)}, added <When at={d.created_at} /></p>
            {(d.extraction_status === "queued" || d.extraction_status === "running") && <p className="small mt-1 flex items-center gap-2"><Working size={15} />{d.extraction_status === "queued" ? "Waiting to be read" : "Reading it"}</p>}
            {d.extraction_status === "failed" && <p className="small mt-1 text-alarm">{d.extraction_error ?? "We couldn’t read this file."}</p>}{d.extraction_status === "done" && d.extraction_error && <p className="small mt-1 text-soft">{d.extraction_error}</p>}</div>
          <a href={`/api/documents/${d.id}`} aria-label={`Download ${d.filename}`} className="rounded-full p-2 text-soft hover:bg-wash"><Download size={17} /></a>
        </li>
      ))}</ul>
      <Tray noun="file" actions={[{ label: "Delete", icon: <Trash2 size={16} />, tone: "alarm", sensitive: { title: (n) => `Delete ${plural(n, "file")}?`, ask: "They’re removed for good. Things you’ve already confirmed from them stay in your vault.", yes: "Yes, delete", hold: "Hold to delete" }, run: (l) => act(() => rpc("documents.delete", { ids: l.map((x) => x.id) }), { done: (n) => `${plural(n, "file")} deleted` }) }]} />
    </>
  );
}
