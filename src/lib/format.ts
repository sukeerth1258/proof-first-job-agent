export const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString("en-IN")} ${n === 1 ? one : many}`;
export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(" ");
export const money = (minor: number, currency: string) => new Intl.NumberFormat("en-IN", { style: "currency", currency, maximumFractionDigits: minor % 100 ? 2 : 0 }).format(minor / 100);
export const dollars = (micros: number) => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: micros && micros < 1e6 ? 3 : 2 }).format(micros / 1e6);
const WORDS = ["No", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten"];
/** For headlines: "Two applications", "14 applications". */
export const counted = (n: number, one: string, many = `${one}s`) => `${WORDS[n] ?? n.toLocaleString("en-IN")} ${n === 1 ? one : many}`;
export const listOf = (a: string[]) => new Intl.ListFormat("en-GB", { type: "conjunction" }).format(a);

const SIGN: Record<string, string> = { INR: "₹", USD: "$", EUR: "€", GBP: "£", AUD: "A$", CAD: "C$", SGD: "S$", NZD: "NZ$", HKD: "HK$", JPY: "¥", BRL: "R$" };
/** Short sums, spelled the same by the server and every browser: ₹12 lakh, $120k. */
function short(n: number, c: string) {
  const at = (by: number, unit: string) => `${SIGN[c] ?? `${c} `}${+(n / by).toFixed(n / by < 10 ? 1 : 0)}${unit}`;
  if (c === "INR" && n >= 1e5) return n >= 1e7 ? at(1e7, " crore") : at(1e5, " lakh");
  return n >= 1e6 ? at(1e6, "m") : n >= 1e4 ? at(1e3, "k") : `${SIGN[c] ?? `${c} `}${n % 1 ? n.toFixed(2) : n}`;
}
const PER = { year: "a year", month: "a month", week: "a week", day: "a day", hour: "an hour" } as const;
export function salaryText(j: { salary_min: number | null; salary_max: number | null; salary_currency: string | null; salary_period: keyof typeof PER | null; salary_estimated: boolean }): string | null {
  const { salary_min: a, salary_max: b, salary_currency: c } = j;
  if ((!a && !b) || !c) return null;
  const f = (n: number) => short(n, c);
  return `${a && b && a !== b ? `${f(a)} to ${f(b)}` : a ? (b ? f(a) : `From ${f(a)}`) : `Up to ${f(b!)}`}${j.salary_period ? ` ${PER[j.salary_period]}` : ""}${j.salary_estimated ? ", estimated" : ""}`;
}
export type DateStyle = "date" | "short" | "time" | "ago";
export function formatDate(iso: string, style: DateStyle, o: { now?: number; timeZone?: string } = {}): string {
  const d = new Date(iso), tz = { timeZone: o.timeZone };
  if (Number.isNaN(d.getTime())) return "";
  if (style === "ago") {
    const s = ((o.now ?? Date.now()) - d.getTime()) / 1000, a = Math.abs(s), rtf = new Intl.RelativeTimeFormat("en-GB", { numeric: "auto" });
    if (a < 45) return s >= 0 ? "just now" : "in a moment";
    for (const [unit, size, limit] of [["minute", 60, 3600], ["hour", 3600, 86400], ["day", 86400, 86400 * 30]] as const) if (a < limit) return rtf.format(-Math.round(s / size) || (s > 0 ? -1 : 1), unit);
  }
  if (style === "time") return new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true, ...tz }).format(d);
  return new Intl.DateTimeFormat("en-GB", { day: "numeric", month: style === "short" ? "short" : "long", ...(style === "date" || d.getFullYear() !== new Date(o.now ?? Date.now()).getFullYear() ? { year: "numeric" } : {}), ...tz }).format(d);
}
export const bytes = (n: number) => (n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`);
