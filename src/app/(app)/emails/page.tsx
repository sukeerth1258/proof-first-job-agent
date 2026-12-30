import { Pills } from "@/components/pills";
import { Selection } from "@/components/selection";
import { EMAIL, ORIGIN } from "@/components/status";
import { ButtonLink, Empty, Heading, Masthead, Note } from "@/components/ui";
import { counted } from "@/lib/format";
import { requireViewer } from "@/server/auth";
import { isConfigured } from "@/server/env";
import { listCompanies } from "@/server/services/companies";
import { listContacts } from "@/server/services/contacts";
import { listJobs } from "@/server/services/jobs";
import { Across } from "../companies/tools";
import { Ledger, type Address } from "./ledger";

export const metadata = { title: "Email discovery" };
const STATUSES = Object.keys(EMAIL.map) as (keyof typeof EMAIL.map)[];
export default async function Emails({ searchParams }: PageProps<"/emails">) {
  const v = await requireViewer(), p = (await searchParams).status, only = STATUSES.find((s) => s === p);
  const [contacts, mine, companies] = await Promise.all([listContacts(v.userId), listJobs(v.userId, { mine: true }), listCompanies({})]), hunter = isConfigured("hunter"), finder = hunter || isConfigured("snov");
  const all: Address[] = contacts.flatMap((c) => c.emails.map((e) => ({ ...e, person: c.full_name, role: c.title, company: { id: c.company_id, name: c.company_name }, blocked: c.blocked, jobs: mine.jobs.filter((j) => j.company_id === c.company_id).map((j) => ({ id: j.id, title: j.title })) })));
  const list = only ? all.filter((a) => a.status === only) : all, good = all.filter((a) => a.status === "valid").length, n = (s: string) => all.filter((a) => a.status === s).length;
  return (
    <Selection>
      <Masthead title={!all.length ? "We’ll never call a guess a fact." : good ? `${counted(good, "address", "addresses")} confirmed to work${all.length > good ? `, ${all.length - good} not` : ""}.` : `${counted(all.length, "address", "addresses")}, none confirmed yet.`} actions={<Across hunter={hunter} companies={companies.filter((c) => c.domain).map((c) => ({ id: c.id, name: c.name, domain: c.domain! }))} />}>
        Every address shows how it was found, whether a mail server has confirmed it, and when that was last checked.
      </Masthead>
      {!finder && <Note tone="gold" className="mb-8 max-w-[70ch]">No email provider is connected on this site. Addresses that companies publish themselves still show up, but they can’t be checked.</Note>}
      {all.length > 0 && <div className="mb-6"><Pills label="Status" items={[{ text: "All", href: "/emails", on: !only, n: all.length }, ...STATUSES.filter((s) => n(s)).map((s) => ({ text: EMAIL.map[s][0], href: `/emails?status=${s}`, on: only === s, n: n(s) }))]} /></div>}
      {list.length ? <Ledger list={list} finder={finder} claude={isConfigured("anthropic")} /> : <Empty title={only ? "None with that status." : "No addresses yet."} action={only ? <ButtonLink href="/emails">Show all of them</ButtonLink> : <ButtonLink href="/companies" tone="solid">Pick a company</ButtonLink>}>{!only && "Find the people at a company first. Any address they or the company publish is added here."}</Empty>}
      <section className="mt-16 grid gap-x-14 gap-y-10 lg:grid-cols-2">
        <div><Heading>What each status means</Heading><dl className="grid gap-4">{STATUSES.map((s) => <div key={s} className="grid grid-cols-[8.5rem_1fr] items-baseline gap-4"><dt><EMAIL.Chip of={s} /></dt><dd className="text-soft">{EMAIL.map[s][3]}.</dd></div>)}</dl></div>
        <div><Heading>How an address gets here</Heading><dl className="grid gap-4">{(["public", "provider", "inferred", "user"] as const).map((o) => <div key={o} className="grid gap-1.5"><dt><ORIGIN.Chip of={o} /></dt><dd className="text-soft">{{ public: "It’s on a public page, and we link to it.", provider: "A contact database such as Hunter had it.", inferred: "We worked it out from how colleagues’ addresses are written. It stays marked as a guess even if you use it.", user: "You typed it in." }[o]}</dd></div>)}</dl></div>
      </section>
    </Selection>
  );
}
