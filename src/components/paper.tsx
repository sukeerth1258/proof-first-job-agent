import { ArrowDown, ArrowUp, Plus, X } from "lucide-react";
import Link from "next/link";
import type { KeyboardEvent, ReactNode } from "react";
import { LINK, RESUME_LOOK, type LetterContent, type ResumeContent, type ResumeSection, type Template } from "@/lib/documents";
import { cx } from "@/lib/format";
import { paperFont } from "./paper-font";

/** Why a spot on the page can't be backed up, by the spot's name. */
export type Flags = ReadonlyMap<string, string>;
type Change<T> = (f: (v: T) => T) => void;
const A4 = 5.9528; // One hundredth of the page's width, in points.

/** A4 in the same proportions as the PDF. On narrow screens the words stay readable and the page simply gets longer. */
function Page({ size, pad, ink = "#211A1C", label, className, children }: { size: number; pad: number; ink?: string; label: string; className?: string; children: ReactNode }) {
  return (
    <div className={cx("w-full [container-type:inline-size]", className)}>
      <article aria-label={label} data-paper className={cx(paperFont.className, "bg-[#fffdfa] text-[#211a1c] [color-scheme:light] shadow-[0_2px_4px_-2px_var(--shade),0_40px_80px_-46px_var(--shade)]")}
        style={{ fontSize: `max(0.82rem, ${size / A4}cqw)`, lineHeight: 1.38, padding: `min(${(pad - 6) / size}em, 8cqw) min(${pad / size}em, 7cqw)`, minHeight: "141.42cqw", ["--ink-paper" as string]: ink }}>{children}</article>
    </div>
  );
}
export const focusSpot = (at: string) => requestAnimationFrame(() => { const el = document.querySelector<HTMLElement>(`[data-at="${CSS.escape(at)}"]`); el?.focus(); el?.scrollIntoView({ block: "center", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }); });

/** Text on the page that can be typed over. It grows with what's in it. */
export function Write({ at, value, onChange, label, placeholder, flag, inline, lines, free, tall, className, max = 600, onEnter, onErase }: { at: string; value: string; onChange: (v: string) => void; label: string; placeholder?: string; flag?: string; inline?: boolean; lines?: boolean; /** Ordinary writing: Enter starts a new line. */ free?: boolean; tall?: boolean; className?: string; max?: number; onEnter?: () => void; onErase?: () => void }) {
  const keys = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !free && !(lines && e.shiftKey)) { e.preventDefault(); onEnter?.(); }
    if (e.key === "Backspace" && !value && onErase) { e.preventDefault(); onErase(); }
  };
  return (
    <span className={cx("relative min-w-0 rounded-[2px] transition-colors hover:bg-(--write,#4a10250d) focus-within:bg-(--write,#4a102512) focus-within:shadow-[0_2px_0_var(--write-line,#7b263f)]", inline ? "inline-grid max-w-full align-baseline" : "grid", tall && "-mb-[0.2em] [&>*]:pb-[0.2em]", flag && "bg-[#97182b14]", className)}>
      <span aria-hidden="true" className="invisible whitespace-pre-wrap [grid-area:1/1] [overflow-wrap:anywhere]">{value || placeholder}{"\u200b"}</span>
      <textarea data-at={at} rows={1} cols={1} value={value} placeholder={placeholder} aria-label={label} aria-invalid={flag ? true : undefined} title={flag} maxLength={max} onChange={(e) => onChange(lines || free ? e.target.value : e.target.value.replace(/\s*\n\s*/g, " "))} onKeyDown={keys}
        className={cx("w-full resize-none overflow-hidden border-0 bg-transparent p-0 whitespace-pre-wrap -my-1 h-[calc(100%+0.5rem)] py-1 outline-none [color:inherit] [font:inherit] [grid-area:1/1] [overflow-wrap:anywhere] [text-align:inherit] placeholder:text-current placeholder:opacity-50", flag && "underline decoration-[#97182b] decoration-dashed decoration-[1.5px] underline-offset-[3px]")} />
    </span>
  );
}
const TOOL = "grid size-7 place-items-center rounded-full text-[#4a1025] hover:bg-[#4a102518] disabled:opacity-30";
/** Shown while its line is pointed at or being edited. */
export function Tools({ what, up, down, out }: { what: string; up?: () => void; down?: () => void; out: () => void }) {
  return (
    <span className="absolute right-0 bottom-full z-10 mb-0.5 flex rounded-full border border-[#4a102533] bg-[#fffdfa] opacity-0 shadow-[0_6px_16px_-8px_#4a102580] transition-opacity group-focus-within/row:opacity-100 group-hover/row:opacity-100 focus-within:opacity-100">
      <button type="button" className={TOOL} disabled={!up} onClick={up} aria-label={`Move up: ${what}`}><ArrowUp size={14} /></button><button type="button" className={TOOL} disabled={!down} onClick={down} aria-label={`Move down: ${what}`}><ArrowDown size={14} /></button><button type="button" className={TOOL} onClick={out} aria-label={`Take out: ${what}`}><X size={14} /></button>
    </span>
  );
}
export const swap = <T,>(l: T[], i: number, j: number) => { const n = [...l]; [n[i], n[j]] = [n[j]!, n[i]!]; return n; };
export const put = <T,>(l: T[], i: number, v: T) => l.map((x, k) => (k === i ? v : x));
export const Flagged = ({ flag, children }: { flag?: string; children: ReactNode }) => (flag ? <mark title={flag} className="bg-[#97182b14] text-inherit underline decoration-[#97182b] decoration-dashed underline-offset-[3px]">{children}</mark> : children);

export function ResumePaper({ content: r, template, flags, edit, className }: { content: ResumeContent; template: Template; flags?: Flags; edit?: Change<ResumeContent>; className?: string }) {
  const t = RESUME_LOOK[template], em = (pt: number) => `${pt / t.size}em`, h = r.header, flag = (at: string) => flags?.get(at);
  const head = (k: "name" | "headline" | "email" | "phone" | "location", label: string, inline = true) => (edit ? <Write key={k} at={k} inline={inline} label={label} placeholder={label} value={h[k]} flag={flag(k)} max={200} onChange={(v) => edit((o) => ({ ...o, header: { ...o.header, [k]: v } }))} /> : <Flagged key={k} flag={flag(k)}>{h[k]}</Flagged>);
  const links = (l: string[]) => edit!((o) => ({ ...o, header: { ...o.header, links: l } })), section = (i: number, f: (s: ResumeSection) => ResumeSection) => edit!((o) => ({ ...o, sections: put(o.sections, i, f(o.sections[i]!)) }));
  const h2 = (children: ReactNode) => <h2 className="font-[inherit] font-bold text-(--ink-paper)" style={{ fontSize: "1.18em", fontFamily: "inherit", marginTop: em(t.gap * 0.85), marginBottom: em(3.4), paddingBottom: t.rule ? em(1.7) : 0, borderBottom: t.rule ? "0.07em solid #8a7d80" : 0 }}>{children}</h2>;
  const join = (parts: ReactNode[]) => parts.map((p, i) => <span key={i} className="whitespace-pre-wrap">{i > 0 && "  |  "}{p}</span>);
  const contact = (["email", "phone", "location"] as const).filter((k) => edit || h[k]).map((k) => head(k, { email: "Email", phone: "Phone", location: "Place" }[k]));
  return (
    <Page size={t.size} pad={t.pad} ink={t.ink} label={`${h.name || "Your"} resume`} className={className}>
      <header className={t.center ? "text-center" : ""}>
        <p className="font-bold text-(--ink-paper)" style={{ fontSize: "2.1em", lineHeight: 1.15 }}>{head("name", "Your name")}</p>
        {(edit || h.headline) && <p className="font-semibold" style={{ marginTop: em(2) }}>{head("headline", "What you do")}</p>}
        {contact.length > 0 && <p style={{ marginTop: em(2) }}>{join(contact)}</p>}
        {(edit || h.links.length > 0) && <p style={{ marginTop: em(2) }}>{join([...h.links.map((l, i) => (edit ? <Write key={i} at={`link:${i}`} inline label={`Link ${i + 1}`} placeholder="github.com/you" value={LINK(l)} max={280} onChange={(v) => links(put(h.links, i, v.trim() ? `https://${v.trim().replace(/^https?:\/\//i, "")}` : ""))} onErase={() => links(h.links.filter((_, k) => k !== i))} /> : <span key={l} className="[overflow-wrap:anywhere]">{LINK(l)}</span>)),
          ...(edit && h.links.length < 6 ? [<Add key="add" onClick={() => { links([...h.links, ""]); focusSpot(`link:${h.links.length}`); }}>Add a link</Add>] : [])])}</p>}
      </header>
      {(edit || r.summary.text) && <section>{h2("Summary")}{edit ? <Write at="summary" label="Summary" placeholder="Two or three sentences about you. You can leave this out." value={r.summary.text} flag={flag("summary")} onChange={(text) => edit((o) => ({ ...o, summary: { ...o.summary, text } }))} /> : <p><Flagged flag={flag("summary")}>{r.summary.text}</Flagged></p>}</section>}
      {r.skills.length > 0 && <section>{h2("Skills")}<p>{r.skills.map((s, i) => (
        <span key={s.name}>{edit
          ? <span className="group/skill inline-flex items-baseline whitespace-nowrap"><Flagged flag={flag(`skill:${s.name}`)}>{s.name}</Flagged><button type="button" data-at={`skill:${s.name}`} aria-label={`Take out ${s.name}`} title={`Take out ${s.name}`} onClick={() => edit((o) => ({ ...o, skills: o.skills.filter((x) => x.name !== s.name) }))} className="ml-0.5 grid size-[1.15em] max-sm:-my-1 max-sm:size-6 place-items-center self-center rounded-full text-[#4a1025] opacity-45 group-hover/skill:opacity-100 hover:bg-[#4a102518] focus-visible:opacity-100"><X size="0.8em" /></button></span>
          : <Flagged flag={flag(`skill:${s.name}`)}>{s.name}</Flagged>}{i < r.skills.length - 1 && ", "}</span>
      ))}</p></section>}
      {r.sections.map((s, si) => (s.items.length || edit ? (
        <section key={s.id}>
          <div className="group/row relative">{h2(edit ? <Write at={`section:${s.id}`} label="Section heading" value={s.title} max={80} onChange={(title) => section(si, (o) => ({ ...o, title }))} /> : s.title)}
            {edit && <Tools what={s.title} up={si ? () => edit((o) => ({ ...o, sections: swap(o.sections, si, si - 1) })) : undefined} down={si < r.sections.length - 1 ? () => edit((o) => ({ ...o, sections: swap(o.sections, si, si + 1) })) : undefined} out={() => edit((o) => ({ ...o, sections: o.sections.filter((_, k) => k !== si) }))} />}</div>
          {s.items.map((i, ii) => {
            const items = (f: (l: ResumeSection["items"]) => ResumeSection["items"]) => section(si, (o) => ({ ...o, items: f(o.items) })), bullets = (f: (l: typeof i.bullets) => typeof i.bullets) => items((l) => put(l, ii, { ...l[ii]!, bullets: f(l[ii]!.bullets) })), why = flag(`item:${i.id}`);
            const line = <span className="flex justify-between" style={{ gap: em(12) }}><span className="min-w-0 flex-1 font-semibold"><Flagged flag={why}>{i.heading}</Flagged></span>{i.meta && <span className="shrink-0 text-right">{i.meta}</span>}</span>;
            return (
              <div key={i.id} style={{ marginBottom: em(t.gap * 0.55) }}>
                <div className="group/row relative">{edit ? <button type="button" data-at={`item:${i.id}`} title="This line comes from your proof vault" className="block w-full rounded-[2px] text-left hover:bg-[#4a10250d] focus:bg-[#4a102512]">{line}{i.subheading && <span className="block">{i.subheading}</span>}{i.url && <span className="block [overflow-wrap:anywhere]">{LINK(i.url)}</span>}</button> : <>{line}{i.subheading && <p>{i.subheading}</p>}{i.url && <p className="[overflow-wrap:anywhere]">{LINK(i.url)}</p>}</>}
                  {edit && <Tools what={i.heading} up={ii ? () => items((l) => swap(l, ii, ii - 1)) : undefined} down={ii < s.items.length - 1 ? () => items((l) => swap(l, ii, ii + 1)) : undefined} out={() => items((l) => l.filter((_, k) => k !== ii))} />}</div>
                {i.bullets.length > 0 && <ul>{i.bullets.map((b, k) => { const at = `bullet:${i.id}:${k}`; return (
                  <li key={k} className="group/row relative flex" style={{ marginTop: em(1.5) }}><span aria-hidden="true" className="shrink-0" style={{ width: em(11) }}>•</span>
                    {edit ? <><Write at={at} label={`Point ${k + 1} under ${i.heading}`} placeholder="What you did, and what came of it" value={b.text} flag={flag(at)} className="flex-1" onChange={(text) => bullets((l) => put(l, k, { ...l[k]!, text }))}
                      onEnter={() => { bullets((l) => [...l.slice(0, k + 1), { text: "", claimIds: i.claimId ? [i.claimId] : [] }, ...l.slice(k + 1)]); focusSpot(`bullet:${i.id}:${k + 1}`); }} onErase={() => { bullets((l) => l.filter((_, x) => x !== k)); focusSpot(k ? `bullet:${i.id}:${k - 1}` : `item:${i.id}`); }} />
                      <Tools what={b.text.slice(0, 40) || "empty point"} up={k ? () => bullets((l) => swap(l, k, k - 1)) : undefined} down={k < i.bullets.length - 1 ? () => bullets((l) => swap(l, k, k + 1)) : undefined} out={() => bullets((l) => l.filter((_, x) => x !== k))} /></>
                      : <span className="min-w-0 flex-1 [overflow-wrap:anywhere]"><Flagged flag={flag(at)}>{b.text}</Flagged></span>}</li>
                ); })}</ul>}
                {edit && !i.bullets.length && s.kind !== "certification" && <Add onClick={() => { bullets(() => [{ text: "", claimIds: i.claimId ? [i.claimId] : [] }]); focusSpot(`bullet:${i.id}:0`); }}>Add a point</Add>}
              </div>
            );
          })}
        </section>
      ) : null))}
    </Page>
  );
}
const Add = ({ onClick, children }: { onClick: () => void; children: ReactNode }) => <button type="button" onClick={onClick} className="inline-flex items-center gap-1 rounded-full px-1.5 text-[#7b263f] opacity-75 hover:bg-[#4a102512] hover:opacity-100"><Plus size="0.95em" />{children}</button>;

export function LetterPaper({ name, contact, paragraphs, flags, edit, className }: { name: string; contact: string; paragraphs: LetterContent; flags?: Flags; edit?: Change<LetterContent>; className?: string }) {
  return (
    <Page size={11} pad={60} label="Cover letter" className={className}>
      <p className="font-bold" style={{ fontSize: "1.64em" }}>{name}</p><p className="whitespace-pre-wrap" style={{ marginBottom: "2.5em" }}>{contact}</p>
      {paragraphs.map((p, i) => { const at = `p:${i}`, flag = flags?.get(at); return edit ? (
        <div key={i} className="group/row relative" style={{ marginBottom: "1em", lineHeight: 1.5 }}>
          <Write lines at={at} label={`Paragraph ${i + 1}`} placeholder="Say something here, or press Backspace to take this paragraph out" value={p.text} flag={flag} max={3000} onChange={(text) => edit((l) => put(l, i, { ...l[i]!, text }))}
            onEnter={() => { if (paragraphs.length >= 12) return; edit((l) => [...l.slice(0, i + 1), { text: "", claimIds: [] }, ...l.slice(i + 1)]); focusSpot(`p:${i + 1}`); }} onErase={paragraphs.length > 1 ? () => { edit((l) => l.filter((_, k) => k !== i)); focusSpot(`p:${Math.max(0, i - 1)}`); } : undefined} />
          <Tools what={`paragraph ${i + 1}`} up={i ? () => edit((l) => swap(l, i, i - 1)) : undefined} down={i < paragraphs.length - 1 ? () => edit((l) => swap(l, i, i + 1)) : undefined} out={() => edit((l) => (l.length > 1 ? l.filter((_, k) => k !== i) : l))} />
        </div>
      ) : <p key={i} className="whitespace-pre-wrap [overflow-wrap:anywhere]" style={{ marginBottom: "1em", lineHeight: 1.5 }}><Flagged flag={flag}>{p.text}</Flagged></p>; })}
    </Page>
  );
}
/** The top of a document, as a way into it. The page's text is a picture here: it's neither read out nor reachable by keyboard. */
export function Peek({ href, title, className, children }: { href: string; title: string; className?: string; children: ReactNode }) {
  return <div className={cx("relative max-h-[25rem] overflow-hidden rounded-[4px]", className)}><div inert>{children}</div><Link href={href} className="absolute inset-0 rounded-[4px] bg-linear-to-t from-paper to-transparent to-[8rem]"><span className="sr-only">Open {title}, the one you changed last</span></Link></div>;
}
