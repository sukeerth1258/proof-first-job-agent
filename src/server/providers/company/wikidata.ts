import "server-only";
import { domainOf, normaliseCompany, rootDomain } from "@/lib/text";
import { api } from "../../net/api";

interface Snak { datavalue?: { value: unknown } }
interface Statement { rank: string; mainsnak: Snak; qualifiers?: Record<string, Snak[]> }
interface Entity { id: string; labels?: Record<string, { value: string }>; descriptions?: Record<string, { value: string }>; claims?: Record<string, Statement[]> }
export interface WikiCompany {
  url: string; description: string | null; industry: string | null; headquarters: string | null; founded: string | null; employees: string | null;
  people: { name: string; title: string; url: string }[];
}
const HEADERS = { "user-agent": "ProofFirst/1.0 (company research)", accept: "application/json" };
const PEOPLE: Record<string, string> = { P169: "Chief Executive Officer", P112: "Founder", P1037: "Managing Director", P488: "Chairperson" };

async function entities(ids: string[], props: string): Promise<Record<string, Entity>> {
  if (!ids.length) return {};
  const u = new URL("https://www.wikidata.org/w/api.php");
  u.search = new URLSearchParams({ action: "wbgetentities", ids: ids.slice(0, 50).join("|"), props, languages: "en", format: "json" }).toString();
  return (await api<{ entities: Record<string, Entity> }>("Wikidata", u, { headers: HEADERS })).data.entities ?? {};
}
const current = (e: Entity, p: string) => (e.claims?.[p] ?? []).filter((s) => s.rank !== "deprecated" && !s.qualifiers?.P582 && s.mainsnak.datavalue);
const ref = (s: Statement) => (s.mainsnak.datavalue!.value as { id?: string }).id ?? "";

/** Only returns an entry whose official website is the company's own domain. A matching name isn't enough. */
export async function wikidataCompany(name: string, domain: string): Promise<WikiCompany | null> {
  const u = new URL("https://www.wikidata.org/w/api.php");
  u.search = new URLSearchParams({ action: "wbsearchentities", search: name, language: "en", type: "item", limit: "7", format: "json" }).toString();
  const { data } = await api<{ search: { id: string }[] }>("Wikidata", u, { headers: HEADERS });
  const found = Object.values(await entities((data.search ?? []).map((s) => s.id), "claims|labels|descriptions"));
  const hit = found.find((e) => (e.claims?.P856 ?? []).some((s) => {
    const d = domainOf(s.mainsnak.datavalue?.value as string);
    return d && rootDomain(d) === rootDomain(domain);
  }) && normaliseCompany(e.labels?.en?.value ?? "").split(" ")[0] === normaliseCompany(name).split(" ")[0]);
  if (!hit) return null;
  const people = Object.keys(PEOPLE).flatMap((p) => current(hit, p).map((s) => ({ id: ref(s), title: PEOPLE[p]! })));
  const industry = current(hit, "P452").map(ref)[0], hq = current(hit, "P159").map(ref)[0];
  const labels = await entities([...new Set([...people.map((p) => p.id), industry, hq].filter((x): x is string => !!x))], "labels");
  const label = (id?: string) => (id ? labels[id]?.labels?.en?.value ?? null : null);
  const staff = current(hit, "P1128").at(-1)?.mainsnak.datavalue?.value as { amount?: string } | undefined;
  const born = current(hit, "P571")[0]?.mainsnak.datavalue?.value as { time?: string } | undefined;
  return {
    url: `https://www.wikidata.org/wiki/${hit.id}`, description: hit.descriptions?.en?.value ?? null, industry: label(industry), headquarters: label(hq), founded: born?.time?.slice(1, 5) ?? null,
    employees: staff?.amount ? Number(staff.amount).toLocaleString("en") : null,
    people: people.flatMap((p) => { const n = label(p.id); return n ? [{ name: n, title: p.title, url: `https://www.wikidata.org/wiki/${p.id}` }] : []; }),
  };
}
