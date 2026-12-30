"use client";
import { MapPin } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useState } from "react";
import type { AppRow } from "@/server/services/applications";
import type { JobStatus } from "@/lib/verification";
import { JOB, Line } from "./status";
import { Button, ButtonLink } from "./ui";
import { When } from "./when";

/** Applications waiting for a decision, one on top of the other. */
export function Deck({ apps }: { apps: AppRow[] }) {
  const [at, setAt] = useState(0), top = apps[at % apps.length]!, under = Math.min(2, apps.length - 1);
  return (
    <div className="relative" style={{ paddingBottom: under * 14 }}>
      {Array.from({ length: under }, (_, i) => <div key={i} aria-hidden="true" className="deep fold absolute inset-x-0 top-6" style={{ bottom: (under - 1 - i) * 14, marginInline: (i + 1) * 16, opacity: 0.62 - i * 0.24, zIndex: 0 }} />)}
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.article key={top.id} initial={{ opacity: 0, y: 16, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1, rotate: 0 }} exit={{ opacity: 0, x: 80, rotate: 4, transition: { duration: 0.2 } }} transition={{ type: "spring", stiffness: 320, damping: 30 }} className="deep fold relative z-10 grid gap-6 p-6 sm:p-9">
          <div className="flex flex-wrap items-center gap-3"><JOB.Chip of={top.verification_status as JobStatus} /><span className="small text-soft">Ready <When at={top.updated_at} /></span></div>
          <div><h2 className="display-2">{top.title}</h2><p className="mt-2 text-[1.1rem] text-soft">{top.company_name}{top.location && <Line icon={<MapPin size={16} aria-hidden="true" />} className="max-sm:flex sm:ml-4">{top.location}</Line>}</p></div>
          <div className="flex flex-wrap items-center gap-2.5"><ButtonLink href={`/applications/${top.id}`} tone="solid">Read it and decide</ButtonLink>{apps.length > 1 && <Button tone="quiet" onClick={() => setAt((i) => i + 1)}>Look at the next one <span className="tnum small text-soft">{(at % apps.length) + 1} of {apps.length}</span></Button>}</div>
        </motion.article>
      </AnimatePresence>
    </div>
  );
}
