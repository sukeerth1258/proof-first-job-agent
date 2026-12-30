import type { Pack } from "@/server/services/applications";
import { APP } from "./status";
import { When } from "./when";

const WHAT: Record<string, string> = { note: "Note", email: "Email", submission: "Sending", system: "Update", status: "Update" };
/** Everything that has happened to an application, newest first. */
export function History({ events }: { events: Pack["events"] }) {
  if (!events.length) return <p className="text-soft">Nothing has happened yet.</p>;
  return (
    <ol className="relative grid gap-5 pl-6 before:absolute before:inset-y-2 before:left-[5px] before:w-px before:bg-line-strong">{events.map((e) => (
      <li key={e.id} className="relative grid gap-0.5"><span aria-hidden="true" className={`absolute top-[0.45rem] -left-6 size-[11px] rounded-full border ${e.type === "note" ? "border-gold bg-paper" : "border-accent bg-accent"}`} />
        <p><span className="font-semibold">{e.type === "note" ? "Your note" : e.to_status ? APP.map[e.to_status as "saved"]?.[0] ?? WHAT[e.type] : WHAT[e.type] ?? "Update"}</span> <span className="small text-soft"><When at={e.created_at} as="time" /></span></p>{e.body && <p className="whitespace-pre-wrap text-soft [overflow-wrap:anywhere]">{e.body}</p>}</li>
    ))}</ol>
  );
}
