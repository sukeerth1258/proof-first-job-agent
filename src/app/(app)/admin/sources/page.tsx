import { Heading, Masthead, Pane } from "@/components/ui";
import { SOURCE } from "@/components/status";
import { When } from "@/components/when";
import { counted, plural } from "@/lib/format";
import { missingCredentials } from "@/server/env";
import { requireAdmin } from "@/server/auth";
import { runs } from "@/server/services/admin";
import { listSources } from "@/server/services/jobs";
import { AddBoard, EmployerKey, SyncNow, Toggle } from "../controls";

export const metadata = { title: "Job sources" };
const RUN: Record<string, string> = { ok: "Worked", partial: "Partly worked", failed: "Failed", not_configured: "Not set up", running: "Running" };
export default async function Sources() {
  await requireAdmin();
  const [list, recent] = await Promise.all([listSources(), runs()]), needs = (s: (typeof list)[number]) => (s.id === "adzuna" || s.id === "jsearch" ? missingCredentials(s.id) : []), on = list.filter((s) => s.enabled && !needs(s).length), boards = list.flatMap((s) => s.boards.filter((b) => b.enabled)).length;
  return (
    <>
      <Masthead title={`${counted(on.length, "source")}, ${counted(boards, "employer board").toLowerCase()}.`} actions={<><AddBoard /><SyncNow /></>}>Where vacancies come from, and how the last check of each one went.</Masthead>
      <div className="grid items-start gap-x-14 gap-y-12 lg:grid-cols-12">
        <ul className="glass fold min-w-0 divide-y lg:col-span-7">{list.map((s) => { const missing = needs(s); return (
          <li key={s.id} className="px-5 py-5 sm:px-7">
            <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3"><div className="min-w-0"><h2 className="title-sm">{s.name}</h2><p className="small text-soft">{missing.length ? <>Needs {missing.join(" and ")}</> : s.last_run_at ? <>{RUN[s.last_status ?? ""] ?? "Checked"} <When at={s.last_run_at} /></> : "Not checked yet"}</p></div><Toggle what="source" id={s.id} on={s.enabled} name={s.name} /></div>
            {s.last_error && <p className="small mt-2 text-alarm [overflow-wrap:anywhere]">{s.last_error}</p>}
            {s.boards.length > 0 && <details className="mt-3"><summary className="link w-fit cursor-pointer">{plural(s.boards.length, "board")}</summary><ul className="mt-2 divide-y border-y">{s.boards.map((b) => <li key={b.id} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 py-3"><span className="min-w-0"><span className="block">{b.company}</span><span className="small text-soft">{b.token}{b.synced ? <>, {plural(b.count ?? 0, "vacancy", "vacancies")} <When at={b.synced} /></> : ", not checked yet"}</span>{b.error && <span className="small block text-alarm">{b.error}</span>}</span><Toggle what="board" id={b.id} on={b.enabled} name={b.company} /></li>)}</ul></details>}
          </li>
        ); })}</ul>
        <div className="grid min-w-0 gap-9 lg:col-span-5">
          <Pane><Heading>Direct applications</Heading><p className="mb-5 text-soft">An employer can give you their own Greenhouse or Lever key, so approved applications reach them without a form. Add one only with their written permission.</p><EmployerKey /></Pane>
          <section><Heading>Recent checks</Heading>{recent.length ? <ul className="scroll-quiet max-h-[34rem] divide-y overflow-y-auto border-y" tabIndex={0} aria-label="Recent checks">{recent.map((r) => <li key={r.id} className="py-3"><span className="flex flex-wrap justify-between gap-x-4"><span>{r.source}</span>{r.status === "ok" ? <span className="small text-soft">{r.found} found, {r.inserted} new</span> : r.status in SOURCE.map ? <SOURCE.Chip of={r.status as "failed"} /> : <span className="small text-soft">{RUN[r.status] ?? r.status}</span>}</span><span className="small block text-soft"><When at={r.started_at} as="time" />{r.ms !== null && `, took ${(r.ms / 1000).toFixed(1)} s`}</span>{r.error && <span className="small block text-alarm [overflow-wrap:anywhere]">{r.error}</span>}</li>)}</ul> : <p className="text-soft">None yet.</p>}</section>
        </div>
      </div>
    </>
  );
}
