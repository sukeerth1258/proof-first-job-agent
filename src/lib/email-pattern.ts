const clean = (s: string) => s.normalize("NFKD").replace(/[^\p{L}]/gu, "").toLowerCase().replace(/[^a-z]/g, "");
const split = (name: string) => {
  const p = name.replace(/^(dr|prof|mr|ms|mrs)\.?\s+/i, "").split(/\s+/).map(clean).filter(Boolean);
  return p.length >= 2 ? { first: p[0]!, last: p.at(-1)! } : null;
};
export const PATTERNS = ["{first}.{last}", "{first}", "{first}{last}", "{f}{last}", "{f}.{last}", "{first}{l}", "{first}_{last}", "{first}.{l}", "{last}", "{last}.{first}"] as const;

export function applyPattern(pattern: string, name: string): string | null {
  const n = split(name);
  if (!n) return null;
  const out = pattern.replace(/\{(first|last|f|l)\}/g, (_, k: "first" | "last" | "f" | "l") => ({ first: n.first, last: n.last, f: n.first[0]!, l: n.last[0]! })[k]);
  return /^[a-z][a-z._-]*$/.test(out) ? out : null;
}
/** The one format every known address follows, or null if they disagree or there are too few to say. */
export function detectPattern(known: { name: string; email: string }[]): string | null {
  const usable = known.filter((k) => split(k.name));
  if (usable.length < 2) return null;
  return PATTERNS.find((p) => usable.every((k) => applyPattern(p, k.name) === k.email.split("@")[0])) ?? null;
}
