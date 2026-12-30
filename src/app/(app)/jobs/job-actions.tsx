"use client";
import { Bookmark, BookmarkCheck, PenLine, RefreshCw } from "lucide-react";
import { useAct } from "@/components/toast";
import { Button, ButtonLink } from "@/components/ui";
import { plural } from "@/lib/format";
import { STATUS_NAMES } from "@/lib/job-filters";
import { rpc } from "@/lib/rpc";
import type { AppStatus } from "@/server/services/applications";

type Act = ReturnType<typeof useAct>["act"];
export const saveJobs = (act: Act, ids: string[], saved: boolean, title?: string) =>
  act(() => rpc("jobs.save", { ids, saved }), { done: () => ({ title: saved ? (title ? "Saved" : `${plural(ids.length, "job")} saved`) : "Taken off your list", action: saved ? { label: "See your saved jobs", href: "/generator" } : undefined }) });
export const prepareJobs = (act: Act, ids: string[], then?: () => void) =>
  act(() => rpc("jobs.prepare", { ids }), {
    working: `Starting ${plural(ids.length, "application")}`, then,
    done: (r) => ({ state: r.skipped.length ? "partial" : "done", title: r.started ? `Preparing ${plural(r.started, "application")}` : "Nothing was started", detail: r.skipped.length ? r.skipped.join(" ") : "We’ll tell you when it’s ready to read.", action: { label: "Watch it happen", href: "/generator" } }),
  });
export const recheckJobs = (act: Act, ids: string[]) =>
  act(() => rpc("jobs.recheck", { ids }), {
    working: "Asking the original source",
    done: (r) => (r.length === 1 ? `Checked: ${STATUS_NAMES[r[0]!.status]!.toLowerCase()}` : { title: `${plural(r.length, "job")} checked`, detail: Object.entries(Object.groupBy(r, (x) => x.status)).map(([s, l]) => `${l!.length} ${STATUS_NAMES[s]!.toLowerCase()}`).join(", ") }),
  });

const DEAD = ["closed", "expired", "suspicious"], OPEN: Partial<Record<AppStatus, string>> = { preparing: "See how it’s going", ready_for_review: "Read your application" };
export function JobActions({ job }: { job: { id: string; title: string; saved: boolean; status: string; application_id: string | null; application_status: string | null } }) {
  const { act, busy } = useAct(), started = job.application_id && job.application_status !== "saved" && job.application_status !== "withdrawn", dead = DEAD.includes(job.status);
  return (
    <div className="flex flex-wrap items-center gap-2.5">
      {started ? <ButtonLink tone="solid" href={`/applications/${job.application_id}`}>{OPEN[job.application_status as AppStatus] ?? "Open your application"}</ButtonLink>
        : <Button tone="solid" busy={busy} disabled={dead} title={job.status === "suspicious" ? "We don’t prepare applications for adverts that look like scams" : dead ? "This vacancy isn’t open" : undefined} icon={<PenLine size={17} />} onClick={() => void prepareJobs(act, [job.id])}>Prepare an application</Button>}
      {!started && <Button icon={job.saved ? <BookmarkCheck size={17} /> : <Bookmark size={17} />} disabled={busy} aria-pressed={job.saved} onClick={() => void saveJobs(act, [job.id], !job.saved, job.title)}>{job.saved ? "Saved" : "Save"}</Button>}
      <Button tone="quiet" icon={<RefreshCw size={16} />} disabled={busy} onClick={() => void recheckJobs(act, [job.id])}>Check it’s still open</Button>
    </div>
  );
}
