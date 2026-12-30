import { ChevronLeft, ChevronRight } from "lucide-react";
import Link from "next/link";
import { FindBox } from "@/components/pills";
import { Poll } from "@/components/poll";
import { PickAll, Selection } from "@/components/selection";
import { ButtonLink, buttonClass, Empty, Heading, Masthead } from "@/components/ui";
import { counted } from "@/lib/format";
import { requireViewer } from "@/server/auth";
import { isConfigured } from "@/server/env";
import { word } from "@/server/page";
import { listCompanies } from "@/server/services/companies";
import { listJobs } from "@/server/services/jobs";
import { CompanyRows, type Listed } from "./rows";
import { AddCompany, CompanyTray, Discover } from "./tools";

export const metadata = { title: "Companies" };
const picked = (l: Listed[]) => l.map((c) => ({ id: c.id, title: c.name, sub: c.domain ?? undefined }));
export default async function Companies({ searchParams }: PageProps<"/companies">) {
  const v = await requireViewer(), params = await searchParams, q = word(params.q), page = Math.max(1, Math.min(500, Number(params.page) || 1)), hunter = isConfigured("hunter");
  const saved = q ? null : await listJobs(v.userId, { mine: true }), ids = [...new Set((saved?.jobs ?? []).map((j) => j.company_id).filter((x): x is string => !!x))];
  const [mine, all] = await Promise.all([ids.length ? listCompanies({ ids }) : [], listCompanies({ q, page })]), rest = page === 1 ? all.filter((c) => !ids.includes(c.id)) : all;
  const at = (n: number) => `/companies?${new URLSearchParams({ ...(q ? { q } : {}), page: String(n) })}`;
  return (
    <Selection>
      <Masthead title={q ? (all.length ? `${counted(all.length, "company", "companies")} called something like “${q}”.` : `Nobody here is called “${q}”.`) : mine.length ? `${counted(mine.length, "company", "companies")} behind the jobs you’ve saved.` : "Know who you’re writing to."}
        actions={<><AddCompany /><Discover hunter={hunter} /></>}>
        We read each company’s own website and public records, and link every fact to where it came from.
      </Masthead>
      <div className="mb-8"><FindBox value={q} label="Find a company by name" />{q && <Link href="/companies" className="link mt-3 inline-block">Show every company</Link>}</div>
      {mine.length > 0 && page === 1 && <section className="mb-14"><Heading aside={<PickAll items={picked(mine)} noun="these" />}>Hiring for jobs on your list</Heading><CompanyRows list={mine} /></section>}
      {rest.length > 0 ? <section><Heading aside={<PickAll items={picked(rest)} />}>{q ? "Matching companies" : mine.length ? "Everyone else who’s hiring" : "Companies hiring now"}</Heading><CompanyRows list={rest} /></section>
        : !mine.length && <Empty title={q ? "Try another name, or add it yourself." : "No companies here yet."} action={!q && <ButtonLink href="/jobs" tone="solid">Search for jobs</ButtonLink>}>{q ? "If you know their website, we can look into them right away." : "Every company whose jobs you find shows up here. You can also add one by its website."}</Empty>}
      {(page > 1 || all.length === 40) && <nav aria-label="Pages" className="mt-6 flex justify-between gap-4">{page > 1 ? <Link href={at(page - 1)} className={buttonClass({})}><ChevronLeft size={17} aria-hidden="true" />Back a page</Link> : <span />}{all.length === 40 && <Link href={at(page + 1)} className={buttonClass({})}>More companies<ChevronRight size={17} aria-hidden="true" /></Link>}</nav>}
      <CompanyTray hunter={hunter} />
      {[...mine, ...all].some((c) => c.research_status === "queued" || c.research_status === "running") && <Poll />}
    </Selection>
  );
}
