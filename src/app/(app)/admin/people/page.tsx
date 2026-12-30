import { FindBox } from "@/components/pills";
import { Empty, Masthead } from "@/components/ui";
import { STATE } from "@/components/status";
import { When } from "@/components/when";
import { counted, dollars, plural } from "@/lib/format";
import { requireAdmin } from "@/server/auth";
import { word } from "@/server/page";
import { users } from "@/server/services/admin";
import { GiveCredits, Suspend } from "../controls";

export const metadata = { title: "People" };
export default async function People({ searchParams }: PageProps<"/admin/people">) {
  const me = await requireAdmin(), q = word((await searchParams).q, 100), list = await users(q);
  return (
    <>
      <Masthead title={`${counted(list.length, "person", "people")}${q ? " found" : list.length === 100 ? ", newest first" : ""}.`} />
      <FindBox label="Find by name or email" value={q} />
      {!list.length ? <div className="mt-8"><Empty title={q ? "Nobody by that name or address" : "Nobody has signed up yet"}>{q ? "Try part of their email address." : null}</Empty></div> : (
        <ul className="glass fold mt-8 divide-y">{list.map((u) => (
          <li key={u.id} className="grid items-center gap-x-8 gap-y-3 px-5 py-5 sm:px-7 lg:grid-cols-[minmax(0,1fr)_15rem_17rem]">
            <div className="min-w-0"><p className="title-sm flex flex-wrap items-center gap-x-3">{u.full_name || "No name yet"}{u.role === "admin" && <STATE.Chip of="admin" />}{u.status === "suspended" && <STATE.Chip of="suspended" />}</p><p className="text-soft [overflow-wrap:anywhere]">{u.email}</p><p className="small mt-0.5 text-soft">Joined <When at={u.created_at} as="date" /></p></div>
            <p className="small text-soft"><span className="font-semibold text-ink capitalize">{u.plan}</span> plan<br />{plural(u.applications, "application")}, {plural(u.sent, "email")} sent<br />{dollars(u.spend)} of provider use this month</p>
            <div className="flex flex-wrap gap-2 lg:justify-end"><GiveCredits id={u.id} name={u.full_name || u.email} />{u.id !== me.userId && <Suspend id={u.id} name={u.full_name || u.email} suspended={u.status === "suspended"} />}</div>
          </li>
        ))}</ul>
      )}
    </>
  );
}
