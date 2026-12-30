"use client";
import { Bookmark, Trash2 } from "lucide-react";
import Link from "next/link";
import { Person, type JobChoice } from "@/components/person";
import { Tray } from "@/components/selection";
import { useAct } from "@/components/toast";
import { plural } from "@/lib/format";
import { familyOf } from "@/lib/roles";
import { rpc } from "@/lib/rpc";
import type { Contact } from "@/server/services/contacts";

export interface Group { id: string; name: string; domain: string | null; people: Contact[]; jobs: (JobChoice & { mine: boolean })[] }
export function Groups({ groups, claude, finder }: { groups: Group[]; claude: boolean; finder: boolean }) {
  const { act } = useAct();
  return (
    <>
      <div className="grid gap-12">{groups.map((g) => { const about = g.jobs.find((j) => j.mine) ?? null; return (
        <section key={g.id} aria-labelledby={`g-${g.id}`} className="grid gap-x-10 gap-y-3 xl:grid-cols-[14rem_minmax(0,1fr)]">
          <header className="xl:sticky xl:top-36 xl:self-start"><h2 id={`g-${g.id}`} className="display-2 [overflow-wrap:anywhere]"><Link href={`/companies/${g.id}`} className="underline-offset-4 hover:underline">{g.name}</Link></h2><p className="mt-1 text-soft">{plural(g.people.length, "person", "people")}{about && <>, for <Link href={`/jobs/${about.id}`} className="link">{about.title}</Link></>}</p></header>
          <ul className="glass fold divide-y px-5 sm:px-7">{g.people.map((c) => <Person key={c.id} c={c} pick family={about ? familyOf(about.title) : undefined} jobs={g.jobs} claude={claude} finder={finder} />)}</ul>
        </section>
      ); })}</div>
      <Tray noun="person" many="people" actions={[
        { label: "Save", icon: <Bookmark size={16} />, tone: "solid", run: (l) => act(() => rpc("contacts.save", { ids: l.map((x) => x.id), saved: true }), { done: `${plural(l.length, "person", "people")} saved` }) },
        { label: "Delete", icon: <Trash2 size={16} />, tone: "alarm", sensitive: { title: (n) => `Delete ${plural(n, "person", "people")}?`, ask: "Their details and addresses go from your account. Emails you’ve already sent stay in your history.", yes: "Delete them", hold: "Hold to delete" }, run: (l) => act(() => rpc("contacts.delete", { ids: l.map((x) => x.id) }), { done: (n) => `${plural(n, "person", "people")} deleted` }) },
      ]} />
    </>
  );
}
