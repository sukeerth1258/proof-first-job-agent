import { Masthead, Note } from "@/components/ui";
import { requireAdmin } from "@/server/auth";
import { settings } from "@/server/services/admin";
import { NumberSetting, StopEveryone } from "../controls";

export const metadata = { title: "Site settings" };
export default async function SiteSettings() {
  await requireAdmin();
  const list = await settings(), stop = list.find((s) => s.key === "emergency_stop");
  return (
    <>
      <Masthead title="How the site behaves for everyone." />
      <div className="grid items-start gap-x-14 gap-y-10 lg:grid-cols-12">
        <ul className="glass fold min-w-0 divide-y px-5 sm:px-7 lg:col-span-7">{list.filter((s) => typeof s.value === "number").map((s) => <li key={s.key} className="py-6"><NumberSetting key={String(s.value)} id={s.key} label={s.description} value={s.value as number} /></li>)}</ul>
        {stop && <section className="glass-strong fold grid gap-4 p-5 sm:p-8 lg:col-span-5"><h2 className="title">Stop everything</h2><p className="text-soft">Halts every submission, email and paid lookup, for everyone, at once. People can still read and edit, and they see that it’s paused.</p>{stop.value === true && <Note tone="alarm">Everything is stopped right now.</Note>}<div><StopEveryone on={stop.value === true} /></div></section>}
      </div>
    </>
  );
}
