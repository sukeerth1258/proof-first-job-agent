"use client";
import { Check } from "lucide-react";
import { RESUME_LOOK, TEMPLATES, type Template } from "@/lib/documents";
import { cx } from "@/lib/format";

const SAYS: Record<Template, string> = { classic: "Centred, with rules", modern: "Burgundy headings", compact: "Smaller type, fits more" };
/** A small drawing of each layout, so the choice can be seen before it's made. */
function Sketch({ of }: { of: Template }) {
  const t = RESUME_LOOK[of], bar = (w: string, h = 2, dark = false) => <span className="block rounded-full" style={{ width: w, height: h, background: dark ? t.ink : "#211a1c55", marginInline: t.center && dark ? "auto" : 0 }} />;
  return <span aria-hidden="true" className="grid h-[4.6rem] w-[3.3rem] shrink-0 content-start bg-[#fffdfa] shadow-[0_8px_18px_-12px_var(--shade)]" style={{ padding: t.pad / 8, gap: t.gap / 3.4 }}>{bar("62%", 5, true)}{t.center ? <span className="mx-auto block h-0.5 w-1/2 rounded-full bg-[#211a1c55]" /> : bar("48%")}{[0, 1].map((i) => <span key={i} className="grid" style={{ gap: t.gap / 5 }}><span className="block" style={{ width: t.rule ? "100%" : "40%", height: t.rule ? 1 : 3, background: t.ink, opacity: 0.8 }} />{bar("100%")}{bar("84%")}{of === "compact" && bar("92%")}</span>)}</span>;
}
export function TemplatePick({ value, onChange, name = "template" }: { value: Template; onChange: (t: Template) => void; name?: string }) {
  return (
    <fieldset className="min-w-0"><legend className="mb-2 font-semibold">Layout</legend>
      <div className="grid max-w-3xl grid-cols-3 gap-2 sm:gap-2.5 sm:grid-cols-[repeat(auto-fit,minmax(11.6rem,1fr))]">{TEMPLATES.map((t) => (
        <label key={t} className={cx("flex cursor-pointer items-center gap-3 rounded-[14px_14px_14px_4px] border border-line-strong p-2 max-sm:flex-col max-sm:gap-2 max-sm:pt-3 sm:pr-3 transition-colors hover:border-current has-checked:border-accent has-checked:bg-wash has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-(--ring)")}>
          <input type="radio" name={name} className="sr-only" checked={value === t} onChange={() => onChange(t)} /><Sketch of={t} />
          <span className="leading-tight"><span className="flex items-center gap-2 font-semibold">{RESUME_LOOK[t].name}{value === t && <Check size={16} className="text-accent" aria-hidden="true" />}</span><span className="small text-soft max-sm:sr-only">{SAYS[t]}</span></span>
        </label>
      ))}</div>
    </fieldset>
  );
}
