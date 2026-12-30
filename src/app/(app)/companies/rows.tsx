"use client";
import Link from "next/link";
import { Pick } from "@/components/selection";
import { COMPANY, RUN } from "@/components/status";
import { When } from "@/components/when";
import { plural } from "@/lib/format";
import type { Company } from "@/server/services/companies";

export type Listed = Company & { open_jobs: number; leaders: number };
export function CompanyRows({ list }: { list: Listed[] }) {
  return (
    <ul className="glass fold @container divide-y">{list.map((c) => {
      const about = [c.industry, c.headquarters].filter(Boolean).join(", ");
      return (
        <li key={c.id} className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-3 px-4 py-5 sm:px-6 @3xl:grid-cols-[auto_minmax(0,1fr)_11rem_12rem] @3xl:gap-x-7">
          <Pick item={{ id: c.id, title: c.name, sub: c.domain ?? undefined }} className="mt-0.5 self-start" />
          <div className="min-w-0"><h3 className="title"><Link href={`/companies/${c.id}`} className="underline-offset-4 hover:underline">{c.name}</Link></h3>
            <p className="text-soft">{[c.domain ?? "Website not known", about].filter(Boolean).join(", ")}</p>
            {c.description && <p className="small mt-1.5 line-clamp-2 max-w-[72ch] text-soft">{c.description}</p>}</div>
          <p className="tnum col-start-2 @3xl:col-start-auto @3xl:pt-1">{plural(c.open_jobs, "open job")}{c.leaders > 0 && <span className="text-soft @3xl:block"><span className="@3xl:hidden">, </span>{plural(c.leaders, "leader")} named</span>}</p>
          <div className="col-start-2 grid content-start justify-items-start gap-1.5 @3xl:col-start-auto @3xl:pt-1">{["queued", "running", "failed"].includes(c.research_status) ? <RUN.Chip of={c.research_status} /> : c.last_researched_at ? <COMPANY.Chip of={c.verification_status} /> : <RUN.Chip of="none" />}{c.last_researched_at && <span className="small text-soft">Looked at <When at={c.last_researched_at} /></span>}</div>
        </li>
      );
    })}</ul>
  );
}
