import { Building2, CalendarDays, MapPin, Users } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { MatchDetail, Score } from "@/components/match";
import { JOB, Line, Reasons } from "@/components/status";
import { ButtonLink, Facts, Heading, OutLink } from "@/components/ui";
import { When } from "@/components/when";
import { salaryText } from "@/lib/format";
import { whereText } from "@/lib/job-filters";
import { LABELS } from "@/lib/profile";
import { domainOf } from "@/lib/text";
import type { JobDetail } from "@/server/services/jobs";
import { JobActions } from "./job-actions";

export function JobHead({ j, big, tools }: { j: JobDetail; big?: boolean; tools?: ReactNode }) {
  const where = whereText(j), H = big ? "h1" : "h2";
  return (
    <header className="grid gap-4">
      <div className="flex items-start justify-between gap-3"><JOB.Chip of={j.verification_status} />{tools}</div>
      <H className={big ? "display-1" : "display-2"}>{j.title}</H>
      <p className="flex flex-wrap gap-x-5 gap-y-1.5 text-[1.05rem]">
        <Line icon={<Building2 size={17} className="text-soft" aria-hidden="true" />}>{j.company_id ? <Link href={`/companies/${j.company_id}`} className="link">{j.company_name}</Link> : j.company_name}</Line>
        {where && <Line icon={<MapPin size={17} className="text-soft" aria-hidden="true" />}>{where}</Line>}
        {j.posted_at && <Line icon={<CalendarDays size={17} className="text-soft" aria-hidden="true" />}><span>Posted <When at={j.posted_at} /></span></Line>}
      </p>
      <JobActions job={{ id: j.id, title: j.title, saved: j.saved, status: j.verification_status, application_id: j.application_id, application_status: j.application_status }} />
    </header>
  );
}
export const JobFacts = ({ j }: { j: JobDetail }) => (
  <Facts rows={[
    ["Pay", salaryText(j) ?? "Not published"], ["Kind of job", j.employment_type && LABELS[j.employment_type]], ["Where you’d work", j.workplace_type && LABELS[j.workplace_type]], ["Level", j.experience_level && LABELS[j.experience_level]],
    ["Department", j.department], ["Closes", j.expires_at && <When key="c" at={j.expires_at} as="date" />], ["Original advert", <OutLink key="o" href={j.url}>{domainOf(j.url) ?? j.source_name}</OutLink>],
  ]} />
);
export function WhyStatus({ j }: { j: JobDetail }) {
  return (
    <section>
      <Heading aside={j.verified_at && <span className="small text-soft">Checked <When at={j.verified_at} /></span>}>Is it genuine?</Heading>
      <Reasons list={j.verification_reasons} />
      <h3 className="mt-5 mb-1.5 font-semibold">Where we found it</h3>
      <ul className="grid gap-1">{j.sources.map((s) => <li key={s.url}><OutLink href={s.url}>{s.name}</OutLink><span className="small text-soft">, last seen <When at={s.last_seen_at} /></span></li>)}</ul>
      {j.checks.length > 1 && <details className="mt-4"><summary className="link small w-fit">Every time we checked</summary><ul className="small mt-2 grid gap-1 text-soft">{j.checks.map((c) => <li key={c.checked_at}><When at={c.checked_at} as="time" />, {JOB.map[c.status][0].toLowerCase()}</li>)}</ul></details>}
    </section>
  );
}
export const HowMatch = ({ j }: { j: JobDetail }) => (
  <section><Heading>How you match</Heading><Score score={j.match.score} recommendation={j.match.recommendation} size={84} className="mb-6" /><MatchDetail m={j.match} /></section>
);
export const WhoHires = ({ j }: { j: JobDetail }) => (j.company_id ? <ButtonLink href={`/companies/${j.company_id}?job=${j.id}#people`} icon={<Users size={17} />}>Find who’s hiring</ButtonLink> : null);
