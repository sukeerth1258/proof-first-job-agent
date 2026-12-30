import { FindBox, Pills } from "@/components/pills";
import { Selection } from "@/components/selection";
import { ButtonLink, Empty, Masthead } from "@/components/ui";
import { counted } from "@/lib/format";
import { requireViewer } from "@/server/auth";
import { isConfigured } from "@/server/env";
import { word } from "@/server/page";
import { listContacts } from "@/server/services/contacts";
import { listJobs } from "@/server/services/jobs";
import { AddPerson } from "../companies/tools";
import { Groups, type Group } from "./list";

export const metadata = { title: "Hiring contacts" };
export default async function Contacts({ searchParams }: PageProps<"/contacts">) {
  const v = await requireViewer(), params = await searchParams, q = word(params.q), show = params.show === "saved" ? "saved" : params.show === "verified" ? "verified" : "all";
  const [list, mine] = await Promise.all([listContacts(v.userId, { q, saved: show === "saved", status: show === "verified" ? "valid" : undefined }), listJobs(v.userId, { mine: true })]);
  const groups = new Map<string, Group>();
  for (const c of list) { if (!groups.has(c.company_id)) groups.set(c.company_id, { id: c.company_id, name: c.company_name, domain: c.company_domain, people: [], jobs: mine.jobs.filter((j) => j.company_id === c.company_id).map((j) => ({ id: j.id, title: j.title, mine: true })) }); groups.get(c.company_id)!.people.push(c); }
  const reach = list.filter((c) => !c.blocked && c.emails.some((e) => e.status === "valid")).length, filtered = q || show !== "all", href = (s: string) => `/contacts?${new URLSearchParams({ ...(q ? { q } : {}), ...(s === "all" ? {} : { show: s }) })}`;
  return (
    <Selection>
      <Masthead title={filtered ? `${list.length ? counted(list.length, "person", "people") : "Nobody"} ${show === "saved" ? "on your list" : show === "verified" ? "with an address that works" : "found"}.` : list.length ? `${counted(list.length, "person", "people")} worth writing to${reach ? `, ${reach} with an address that works` : ""}.` : "Write to the person who decides."} actions={<AddPerson tone="soft" />}>
        For each person we show why they matter for the job and exactly where we found them.
      </Masthead>
      {(list.length > 0 || filtered) && <div className="mb-10 flex flex-wrap items-center gap-x-6 gap-y-4"><FindBox value={q} label="Find by name, role or company" keep={{ show: show === "all" ? undefined : show }} /><Pills label="Show" items={[["all", "Everyone"], ["saved", "Saved"], ["verified", "Verified address"]].map(([k, text]) => ({ text: text!, href: href(k!), on: show === k }))} /></div>}
      {list.length ? <Groups groups={[...groups.values()]} claude={isConfigured("anthropic")} finder={isConfigured("hunter") || isConfigured("snov")} />
        : filtered ? <Empty title="Nobody matches that." action={<ButtonLink href="/contacts">Show everyone</ButtonLink>} />
          : <Empty title="Nobody here yet." action={<><ButtonLink href="/companies" tone="solid">Pick a company</ButtonLink><ButtonLink href="/jobs">Find a job first</ButtonLink></>}>Open a company and choose a department. An engineering job goes to a CTO or engineering manager, a marketing job to a CMO or head of growth, and so on.</Empty>}
    </Selection>
  );
}
