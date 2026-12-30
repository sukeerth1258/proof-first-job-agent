"use client";
import { Check, CircleHelp } from "lucide-react";
import { useState } from "react";
import { Hold } from "./hold";
import { Button } from "./ui";

/** The product's central moment, to try before signing up. Everything in it is made up, and says so. */
export function Demo() {
  const [round, setRound] = useState(0), [sealed, setSealed] = useState(false);
  return (
    <figure className="glass-strong fold relative grid gap-5 p-6 sm:p-9 lg:rotate-[1.2deg]">
      <figcaption className="small text-soft">An example, with a made-up job</figcaption>
      <div><p className="display-2">Backend developer</p><p className="mt-1 text-soft">Example Company, Bengaluru</p></div>
      <ul className="grid gap-3 border-t pt-5">
        {["The job is on the company’s own board, and still open", "Resume: every line backed by something you confirmed", "Cover letter: three paragraphs, yours to edit"].map((t) => <li key={t} className="grid grid-cols-[1.3rem_1fr] gap-3"><Check size={18} className="mt-1" aria-hidden="true" />{t}</li>)}
        <li className="grid grid-cols-[1.3rem_1fr] gap-3 text-gold-ink"><CircleHelp size={18} className="mt-1" aria-hidden="true" />One question only you can answer: “Do you need a visa?”</li>
      </ul>
      <div className="flex flex-wrap items-center gap-4 border-t pt-5" key={round}>
        <Hold label="Hold to approve" ask="This is only a demonstration. Nothing is sent." yes="Approve it" done="Approved" onConfirm={async () => { setSealed(true); return null; }} />
        {sealed && <p className="small max-w-[24ch] text-soft">In the real thing you now have ten seconds to change your mind. <Button tone="quiet" size="sm" className="-ml-3.5" onClick={() => { setSealed(false); setRound((r) => r + 1); }}>Take it back</Button></p>}
      </div>
    </figure>
  );
}
