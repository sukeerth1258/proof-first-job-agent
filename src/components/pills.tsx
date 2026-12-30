import Link from "next/link";
import { cx } from "@/lib/format";

/** A short row of filters kept in the address bar. */
export function Pills({ label, items }: { label: string; items: { text: string; href: string; on: boolean; n?: number }[] }) {
  return <nav aria-label={label} className="scroll-quiet -mx-4 overflow-x-auto px-4 py-1 sm:mx-0 sm:px-0"><ul className="flex gap-2">{items.map((i) => <li key={i.href}><Link href={i.href} scroll={false} aria-current={i.on ? "page" : undefined} className={cx("inline-flex items-center gap-2 rounded-full border px-4 py-1.5 whitespace-nowrap transition-colors", i.on ? "border-accent bg-accent text-on-accent" : "border-line-strong hover:border-current")}>{i.text}{i.n !== undefined && <span className="tnum small opacity-75">{i.n}</span>}</Link></li>)}</ul></nav>;
}
/** Search box for a list. Works before any script has loaded. */
export function FindBox({ name = "q", value, label, placeholder, keep = {} }: { name?: string; value?: string; label: string; placeholder?: string; keep?: Record<string, string | undefined> }) {
  return (
    <form role="search" className="flex w-full max-w-md items-center gap-2">
      <label className="flex-1"><span className="sr-only">{label}</span><input type="search" name={name} defaultValue={value} placeholder={placeholder ?? label} className="field !rounded-full" /></label>
      {Object.entries(keep).map(([k, v]) => v && <input key={k} type="hidden" name={k} value={v} />)}
      <button className="min-h-11 rounded-full border border-line-strong bg-glass-strong px-5 font-semibold hover:border-current">Find</button>
    </form>
  );
}
