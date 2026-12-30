import { Masthead } from "@/components/ui";
import { STATE } from "@/components/status";
import { When } from "@/components/when";
import { counted, dollars, plural } from "@/lib/format";
import { requireAdmin } from "@/server/auth";
import { overview } from "@/server/services/admin";
import { EditProvider } from "../controls";

export const metadata = { title: "Providers" };
export default async function Providers() {
  await requireAdmin();
  const { providers, model } = await overview(), ready = providers.filter((p) => p.enabled && !p.missing.length);
  return (
    <>
      <Masthead title={`${counted(ready.length, "provider")} ready to use.`}>The outside services this site calls. Numbers cover the last 30 days.</Masthead>
      <ul className="glass fold divide-y">{providers.map((p) => { const failing = !!p.last_error_at && (!p.last_ok_at || p.last_error_at > p.last_ok_at); return (
        <li key={p.id} className="grid items-start gap-x-10 gap-y-4 px-5 py-6 sm:px-7 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_6rem]">
          <div className="min-w-0"><h2 className="title-sm flex flex-wrap items-center gap-x-3">{p.name}<STATE.Chip of={!p.enabled ? "off" : p.missing.length ? "missing" : failing ? "failing" : p.last_ok_at || p.calls > p.failed ? "working" : "ready"} /></h2>{p.id === "anthropic" && <p className="small text-soft">Using {model}</p>}{p.missing.length > 0 && <p className="small mt-1 text-soft [overflow-wrap:anywhere]">Needs {p.missing.join(" and ")} in the server’s environment.</p>}{failing && p.last_error && <p className="small mt-1 text-alarm [overflow-wrap:anywhere]">{p.last_error}</p>}</div>
          <p className="text-soft">{p.calls ? <>{plural(p.calls, "request")}, {p.failed} failed<br />{dollars(p.cost)} spent{p.latency !== null && `, ${(p.latency / 1000).toFixed(1)} s on average`}</> : "No requests"}{p.last_ok_at && <><br />Last worked <When at={p.last_ok_at} /></>}</p>
          <EditProvider id={p.id} name={p.name} enabled={p.enabled} micros={p.cost_micros_per_call} byToken={p.id === "anthropic"} />
        </li>
      ); })}</ul>
    </>
  );
}
