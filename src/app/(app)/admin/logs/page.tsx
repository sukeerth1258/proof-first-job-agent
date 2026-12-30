import { Heading, Masthead } from "@/components/ui";
import { When } from "@/components/when";
import { counted, plural } from "@/lib/format";
import { requireAdmin } from "@/server/auth";
import { logs } from "@/server/services/admin";
import { Retry } from "../controls";

export const metadata = { title: "Logs" };
const say = (s: string) => { const t = s.replace(/[._]/g, " "); return t[0]!.toUpperCase() + t.slice(1); };
const WHO: Record<string, string> = { user: "Person", admin: "Administrator", system: "System" };
export default async function Logs() {
  await requireAdmin();
  const { errors, audit, dead } = await logs();
  return (
    <>
      <Masthead title={dead.length ? `${counted(dead.length, "background job")} gave up.` : errors.length ? "What went wrong, newest first." : "No errors recorded."} />
      {dead.length > 0 && <ul className="glass-strong fold mb-14 divide-y px-5 sm:px-7">{dead.map((d) => <li key={d.id} className="flex flex-wrap items-center justify-between gap-x-8 gap-y-3 py-4"><div className="min-w-0 flex-1 basis-72"><p className="title-sm">{say(d.type)}</p><p className="small text-soft">{plural(d.attempts, "try", "tries")}{d.finished_at && <>, stopped <When at={d.finished_at} as="time" /></>}</p>{d.last_error && <p className="small mt-1 text-alarm [overflow-wrap:anywhere]">{d.last_error}</p>}</div>{d.retryable ? <Retry id={d.id} /> : <p className="small max-w-56 text-soft">This one reaches people outside the site, so only its owner can start it again.</p>}</li>)}</ul>}
      <div className="grid items-start gap-x-14 gap-y-14 lg:grid-cols-12">
        <section className="min-w-0 lg:col-span-7"><Heading>Errors</Heading>{errors.length ? <ul className="scroll-quiet max-h-[44rem] divide-y overflow-y-auto border-y" tabIndex={0} aria-label="Errors">{errors.map((e) => <li key={e.id} className="py-3.5"><p className="[overflow-wrap:anywhere]">{e.message}</p><p className="small mt-0.5 text-soft [overflow-wrap:anywhere]"><When at={e.created_at} as="time" />, in {e.scope}{e.request_id && `, reference ${e.request_id}`}</p></li>)}</ul> : <p className="text-soft">Nothing here.</p>}</section>
        <section className="glass fold min-w-0 p-5 sm:p-7 lg:col-span-5"><Heading>Who did what</Heading>{audit.length ? <ul className="scroll-quiet max-h-[40rem] divide-y overflow-y-auto" tabIndex={0} aria-label="Audit record">{audit.map((a) => <li key={a.id} className="py-3"><p>{say(a.action)}</p><p className="small text-soft [overflow-wrap:anywhere]">{a.email ?? WHO[a.actor] ?? a.actor}, <When at={a.created_at} as="time" /></p></li>)}</ul> : <p className="text-soft">Nothing recorded yet.</p>}<p className="small mt-4 text-soft">This record can be added to but never changed.</p></section>
      </div>
    </>
  );
}
