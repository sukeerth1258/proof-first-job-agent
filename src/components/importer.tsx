"use client";
import { Download, FileUp } from "lucide-react";
import Link from "next/link";
import { useRef, useState, type DragEvent } from "react";
import { cx, plural } from "@/lib/format";
import { rpc, upload } from "@/lib/rpc";
import { useAct } from "./toast";
import { Button, buttonClass } from "./ui";

/** A real file input dressed as a button, so the keyboard and screen readers get the browser's own behaviour. */
export function FileButton({ label, accept, kind, onDone, tone = "soft", size, done }: { label: string; accept: string; kind: string; onDone?: (id: string, file: File) => void; tone?: "solid" | "soft" | "quiet"; size?: "sm" | "md"; done?: string }) {
  const { act, busy } = useAct(), input = useRef<HTMLInputElement>(null);
  const send = (f?: File) => { if (f) void act(() => upload(kind, f), { working: `Uploading ${f.name}`, done: done ?? "Uploaded", then: (r) => onDone?.(r.id, f) }); if (input.current) input.current.value = ""; };
  return <label className={buttonClass({ tone, size }, cx("cursor-pointer has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-(--ring)", busy && "pointer-events-none opacity-60"))}><FileUp size={18} aria-hidden="true" />{busy ? "Uploading" : label}<input ref={input} type="file" accept={accept} className="sr-only" disabled={busy} onChange={(e) => send(e.target.files?.[0])} /></label>;
}
/** The ways to bring in what you've already written elsewhere. */
export function Importer({ github, claude }: { github: string | null; claude: boolean }) {
  const { act, busy } = useAct(), [over, setOver] = useState(false);
  const drop = (e: DragEvent) => {
    e.preventDefault(); setOver(false);
    const f = e.dataTransfer.files[0];
    if (f) void act(() => upload(/\.zip$/i.test(f.name) ? "linkedin_export" : "resume_upload", f), { working: `Uploading ${f.name}`, done: "Uploaded. Reading it now" });
  };
  return (
    <div onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={drop} className={cx("grid gap-5 rounded-[20px_20px_20px_4px] border border-dashed p-5 transition-colors", over ? "border-current bg-wash" : "border-line-strong")}>
      <div className="grid gap-2"><p className="font-semibold">Your resume</p><p className="small text-soft">{claude ? "A PDF or Word file. We read it and list what we find, for you to check." : "A PDF or Word file. Claude isn’t connected on this site, so we can only pick out skills from it."}</p><div><FileButton label="Upload a resume" kind="resume_upload" accept=".pdf,.docx" done="Uploaded. Reading it now" /></div></div>
      <div className="grid gap-2 border-t pt-5"><p className="font-semibold">LinkedIn</p><p className="small text-soft">On LinkedIn, open Settings, Data privacy, then “Get a copy of your data”. Upload the .zip they send you. We never sign in to LinkedIn for you.</p><div><FileButton label="Upload the .zip" kind="linkedin_export" accept=".zip" done="Uploaded. Reading it now" /></div></div>
      <div className="grid gap-2 border-t pt-5"><p className="font-semibold">GitHub</p>{github ? <><p className="small break-all text-soft">{github.replace(/^https?:\/\//, "")}</p><div><Button icon={<Download size={18} />} busy={busy} onClick={() => void act(() => rpc("github.import", {}), { working: "Reading your public repositories", done: (r) => (r.added ? `${plural(r.added, "project")} to check` : "Nothing new to add") })}>Bring in projects</Button></div></> : <p className="small text-soft"><Link href="/profile" className="link">Add your GitHub address</Link> to bring in your public projects.</p>}</div>
    </div>
  );
}
