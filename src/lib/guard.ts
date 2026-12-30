import { findSkills } from "./skills";
import { normalise } from "./text";

/**
 * Checks generated text against the material it claims to be based on. The model
 * is asked to stay truthful; this is what enforces it.
 */
export interface SourceClaim { id: string; text: string }
export interface Violation { kind: "unknown_claim" | "uncited" | "number" | "skill"; detail: string }

const WORD_NUMBERS: Record<string, string> = { two: "2", three: "3", four: "4", five: "5", six: "6", seven: "7", eight: "8", nine: "9", ten: "10", eleven: "11", twelve: "12", dozen: "12", thirteen: "13", fourteen: "14", fifteen: "15", sixteen: "16", seventeen: "17", eighteen: "18", nineteen: "19", twenty: "20", thirty: "30", forty: "40", fifty: "50", sixty: "60", seventy: "70", eighty: "80", ninety: "90", hundred: "100", thousand: "1000", million: "1000000", doubled: "2", tripled: "3", quadrupled: "4", halved: "50%" };
/** "Could I ask two questions?" and "a 15-minute call" are requests. They say nothing about the applicant, so they need no evidence. */
const withoutRequests = (text: string) => text.replace(/[^.!?\n]*\?/g, (asked) => asked.replace(/\b[a-z\d]+[ -](?:short |quick |brief )?(?:questions?|min(?:ute)?s?)\b/gi, " ")).replace(/\b[a-z\d]+[ -]min(?:ute)?s? (?:call|chat|conversation|talk)\b/gi, " ");
function numbers(text: string): string[] {
  const out: string[] = [];
  for (const m of text.matchAll(/(\d[\d,]*(?:\.\d+)?)\s*(%|percent|k\b|m\b|x\b|\+)?/gi)) {
    let v = m[1]!.replace(/,/g, "").replace(/\.0+$/, "");
    const u = m[2]?.toLowerCase();
    if (u === "k") v = String(Number(v) * 1000);
    if (u === "m") v = String(Number(v) * 1e6);
    out.push(u === "%" || u === "percent" ? `${v}%` : v);
  }
  for (const w of normalise(text).split(" ")) if (WORD_NUMBERS[w]) out.push(WORD_NUMBERS[w]);
  return out;
}

export function checkText(
  text: string, claimIds: string[], claims: ReadonlyMap<string, SourceClaim>,
  /** Text that may also be drawn on, such as the job description or company facts. */
  context = "", o: { requireClaim?: boolean } = {},
): Violation[] {
  const v: Violation[] = [];
  const cited = claimIds.map((id) => claims.get(id));
  claimIds.forEach((id, i) => { if (!cited[i]) v.push({ kind: "unknown_claim", detail: id }); });
  if (o.requireClaim && !cited.some(Boolean)) v.push({ kind: "uncited", detail: text.slice(0, 80) });

  const cite = cited.filter((c): c is SourceClaim => !!c).map((c) => c.text).join("\n");
  const allowed = new Set(numbers(`${cite}\n${context}`));
  for (const n of numbers(withoutRequests(text))) if (!allowed.has(n)) v.push({ kind: "number", detail: n });

  // A skill may be named if any confirmed claim has it, or the job/company text does.
  const known = findSkills([...claims.values()].map((c) => c.text).join("\n") + `\n${context}`);
  for (const s of findSkills(text)) if (!known.includes(s)) v.push({ kind: "skill", detail: s });
  return v;
}

/** Did this quote really appear in the document it's attributed to? */
export function quoteAppears(quote: string, source: string): boolean {
  const q = normalise(quote);
  return q.length >= 2 && normalise(source).includes(q);
}
export function describe(v: Violation): string {
  switch (v.kind) {
    case "number": return `the figure ${v.detail} isn't in the evidence it cites`;
    case "skill": return `${v.detail} isn't in your confirmed claims`;
    case "uncited": return "it wasn't backed by any claim";
    case "unknown_claim": return "it cited a claim that doesn't exist or isn't confirmed";
  }
}
