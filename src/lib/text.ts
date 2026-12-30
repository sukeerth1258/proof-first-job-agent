const NAMED: Record<string, string> = {
  amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", ndash: "–", mdash: "—", rsquo: "’", lsquo: "‘",
  rdquo: "”", ldquo: "“", bull: "•", hellip: "…", middot: "·", copy: "©", reg: "®", trade: "™", euro: "€", pound: "£",
};
export function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] === "#") {
      const n = e[1]?.toLowerCase() === "x" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : "";
    }
    return NAMED[e.toLowerCase()] ?? m;
  });
}

/** Plain text from untrusted HTML. We never store or render the original markup. */
export function htmlToText(html: string): string {
  let s = html;
  // Some boards return HTML that has itself been escaped.
  if (!/<[a-z]/i.test(s) && /&lt;\/?[a-z]/i.test(s)) s = decodeEntities(s);
  s = s
    .replace(/<(script|style|noscript|template|svg)\b[\s\S]*?<\/\1\s*>/gi, " ")
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<li\b[^>]*>/gi, "\n• ")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|ul|ol|h[1-6]|tr|section|article|header|footer|table)\s*>/gi, "\n")
    .replace(/<h[1-6]\b[^>]*>/gi, "\n\n")
    .replace(/<[^>]+>/g, " ");
  return tidy(decodeEntities(s));
}
export function tidy(s: string): string {
  return s
    .replace(/\r/g, "")
    .replace(/[\u200b-\u200f\u202a-\u202e\u2060-\u2064\ufeff]/g, "")
    .replace(/[^\S\n]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/•\n+/g, "• ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
export const normalise = (s: string) =>
  s.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^\p{L}\p{N}+#.]+/gu, " ").trim();
export const slugify = (s: string) => normalise(s).replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40).replace(/-+$/, "");

export function normaliseCompany(name: string): string {
  return normalise(name)
    .replace(/\b(inc|incorporated|llc|ltd|limited|pvt|private|gmbh|corp|corporation|co|company|plc|ag|sa|bv|software private limited|technologies|holdings)\b\.?/g, " ")
    .replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}
export function domainOf(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    const h = new URL(/^https?:/i.test(url) ? url : `https://${url}`).hostname.toLowerCase().replace(/^www\./, "");
    return h.includes(".") ? h : null;
  } catch {
    return null;
  }
}
const SECOND_LEVEL = /^(co|com|net|org|gov|ac|edu|in)\.[a-z]{2}$/;
/** example.co.in from careers.example.co.in */
export function rootDomain(host: string): string {
  const p = host.split(".");
  return p.slice(SECOND_LEVEL.test(p.slice(-2).join(".")) ? -3 : -2).join(".");
}
/** Only http(s) links ever reach an href. */
export function safeUrl(u: string | null | undefined): string | null {
  if (!u) return null;
  try {
    const x = new URL(u);
    return x.protocol === "https:" || x.protocol === "http:" ? x.toString() : null;
  } catch {
    return null;
  }
}
