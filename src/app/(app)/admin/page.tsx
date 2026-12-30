import Link from "next/link";
import { APP } from "@/components/status";
import { Facts, Heading, Masthead, Note, Pane } from "@/components/ui";
import { When } from "@/components/when";
import { counted, dollars, formatDate, money, plural } from "@/lib/format";
import { requireAdmin } from "@/server/auth";
import { overview, settings } from "@/server/services/admin";
import { Columns } from "./columns";

export const metadata = { title: "Administration" };
const QUEUE: Record<string, string> = { queued: "Waiting", running: "Running", done: "Finished", dead: "Gave up", failed: "Failed" };
const lateBy = (iso: string | null) => (iso ? Date.now() - Date.parse(iso) : 0);
export default async function Admin() {
  await requireAdmin();
  const [o, config] = await Promise.all([overview(), settings()]), t = o.totals, stopped = config.some((c) => c.key === "emergency_stop" && c.value === true), dead = o.queue.find((q) => q.status === "dead")?.n ?? 0, queued = o.queue.find((q) => q.status === "queued"), stuck = lateBy(queued?.oldest ?? null) > 15 * 60_000;
  const broken = o.providers.filter((p) => p.enabled && !p.missing.length && p.last_error_at && (!p.last_ok_at || p.last_error_at > p.last_ok_at)), unset = o.providers.filter((p) => p.enabled && p.missing.length);
  const wrong = [
    stopped && { id: "stop", text: "Sending and submitting are stopped for everyone.", href: "/admin/settings", go: "Open settings" },
    stuck && { id: "stuck", text: <>Background work isn’t being picked up. The oldest piece has waited since <When at={queued!.oldest!} as="time" />.</>, href: "/admin/logs", go: "Open logs" },
    dead > 0 && { id: "dead", text: `${plural(dead, "background job")} gave up after several tries.`, href: "/admin/logs", go: "See which" },
    ...broken.map((p) => ({ id: p.id, text: `${p.name} failed the last time it was used.`, href: "/admin/providers", go: "See why" })),
    t.errors24 > 0 && { id: "errors", text: `${plural(t.errors24, "error")} in the last 24 hours.`, href: "/admin/logs", go: "Read them" },
  ].filter((x) => !!x);
  const days = (k: "signups" | "applications") => o.days.map((d) => ({ label: formatDate(d.day, "short", { timeZone: "UTC" }), n: d[k] }));
  return (
    <>
      <Masthead title={wrong.length ? `${counted(wrong.length, "thing")} to look at.` : "Everything is running."}>{plural(t.users, "person", "people")} signed up, {t.active7} of them active this week. {t.paying} on a paid plan.</Masthead>
      <div className="grid items-start gap-x-14 gap-y-12 lg:grid-cols-12">
        <div className="grid min-w-0 gap-12 lg:col-span-7">
          {wrong.length > 0 && <ul className="glass-strong fold divide-y px-5 sm:px-7">{wrong.map((w) => <li key={w.id} className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 py-4"><span className="min-w-0">{w.text}</span><Link href={w.href} className="link">{w.go}</Link></li>)}</ul>}
          <Pane className="grid gap-10 sm:grid-cols-2"><Columns title="New people" unit={["person", "people"]} days={days("signups")} /><Columns title="Confirmed applications" unit={["application", "applications"]} days={days("applications")} /></Pane>
          <section><Heading>Where applications stand</Heading>{o.statuses.length ? <ul className="divide-y border-y">{o.statuses.map((s) => <li key={s.status} className="flex justify-between py-2.5"><span>{APP.map[s.status as keyof typeof APP.map]?.[0] ?? s.status}</span><span className="tnum">{s.n}</span></li>)}</ul> : <p className="text-soft">Nobody has started one yet.</p>}</section>
        </div>
        <div className="grid gap-9 lg:col-span-5 lg:-mt-20">
          <Pane level="deep"><p className="text-soft">Taken this month</p><p className="display-1 mt-1">{money(t.revenue, "INR")}</p><p className="mt-3">Providers cost {dollars(t.spend)} in the same time.</p></Pane>
          <Pane><Heading>So far</Heading><Facts rows={[["Confirmed applications", t.submitted.toLocaleString("en-IN")], ["Emails sent", t.emails.toLocaleString("en-IN")], ["Open vacancies", t.jobs.toLocaleString("en-IN")], ["Companies", t.companies.toLocaleString("en-IN")]]} /></Pane>
          <Pane><Heading>Background work</Heading>{o.queue.length ? <Facts rows={o.queue.map((q) => [QUEUE[q.status] ?? q.status, q.n.toLocaleString("en-IN")])} /> : <p className="text-soft">Nothing has run yet.</p>}</Pane>
          {unset.length > 0 && <Note>{unset.map((p) => p.name).join(", ")} {unset.length === 1 ? "has" : "have"} no credentials yet, so what {unset.length === 1 ? "it does" : "they do"} stays switched off. <Link href="/admin/providers" className="link">See what’s missing</Link></Note>}
        </div>
      </div>
    </>
  );
}
