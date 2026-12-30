import { ImagePlus, Trash2 } from "lucide-react";
import Image from "next/image";
import type { ReactNode } from "react";
import { PORTFOLIO_TEMPLATES, type PortfolioContent } from "@/lib/documents";
import { cx } from "@/lib/format";
import { Flagged, put, swap, Tools, Write, type Flags } from "./paper";
import { OutLink } from "./ui";

export type PortfolioTemplate = (typeof PORTFOLIO_TEMPLATES)[number];
/** Given only in the editor. Without it this is a plain page that needs no script. */
export interface PortfolioEdit { set: (f: (p: PortfolioContent) => PortfolioContent) => void; picture: (at: string, file: File) => void }
interface Props { content: PortfolioContent; template: PortfolioTemplate; src: (imageId: string) => string; flags?: Flags; edit?: PortfolioEdit }
type Project = PortfolioContent["projects"][number];

/** What someone sees at the public address. It's sized by its own width, so the editor shows the real layout. */
export function PortfolioView({ content: c, template, src, flags, edit }: Props) {
  const flag = (at: string) => flags?.get(at), set = edit?.set;
  // Inside the editor, the page already has its own main heading.
  const Name = edit ? "h2" : "h1";
  const words = (at: string, value: string, label: string, change: (p: PortfolioContent, v: string) => PortfolioContent, o: { placeholder?: string; lines?: boolean; tall?: boolean; max?: number } = {}) =>
    set ? <Write key={at} at={at} label={label} placeholder={o.placeholder ?? label} lines={o.lines} tall={o.tall} max={o.max ?? 200} value={value} flag={flag(at)} onChange={(v) => set((p) => change(p, v))} /> : <Flagged flag={flag(at)}>{value}</Flagged>;
  const name = words("name", c.name, "Your name", (p, v) => ({ ...p, name: v }), { tall: true }), headline = (set || c.headline) && words("headline", c.headline, "What you do", (p, v) => ({ ...p, headline: v }));
  const intro = (set || c.intro) && words("intro", c.intro, "Introduction", (p, v) => ({ ...p, intro: v }), { lines: true, max: 3000, placeholder: "Who you are and what you like working on, in a few sentences." });
  const text = (i: number) => words(`project:${c.projects[i]!.id}`, c.projects[i]!.text, `About ${c.projects[i]!.title}`, (p, v) => ({ ...p, projects: put(p.projects, i, { ...p.projects[i]!, text: v }) }), { lines: true, max: 3000, placeholder: "What it does, and what you did." });
  const tools = (i: number) => set && <Tools what={c.projects[i]!.title} up={i ? () => set((p) => ({ ...p, projects: swap(p.projects, i, i - 1) })) : undefined} down={i < c.projects.length - 1 ? () => set((p) => ({ ...p, projects: swap(p.projects, i, i + 1) })) : undefined} out={() => set((p) => ({ ...p, projects: p.projects.filter((_, k) => k !== i) }))} />;
  const drop = (at: string) => set!((p) => (at === "me" ? { ...p, imageId: null } : { ...p, projects: p.projects.map((x) => (x.id === at ? { ...x, imageId: null } : x)) }));
  /** A picture, or in the editor a place to add one. */
  const picture = (at: string, id: string | null, alt: string, className: string, offer = true): ReactNode => (id || (edit && offer)) && (
    <div className={cx("group/pic relative overflow-hidden", className, !id && "!aspect-auto min-h-0")}>
      {id && <Image src={src(id)} alt={alt} fill unoptimized sizes="100vw" className="object-cover" />}
      {edit && <div className={cx("flex gap-2", id ? "absolute right-3 bottom-3" : "")}>
        <label className="inline-flex cursor-pointer items-center gap-2 rounded-full border border-current/40 bg-(--chip) px-3.5 py-1.5 text-[0.9rem] text-(--chip-ink) hover:border-current has-focus-visible:outline-2 has-focus-visible:outline-offset-2"><input type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; if (f) edit.picture(at, f); e.target.value = ""; }} /><ImagePlus size={16} aria-hidden="true" />{id ? "Change picture" : at === "me" ? "Add your picture" : "Add a picture"}<span className="sr-only"> for {alt}</span></label>
        {id && <button type="button" onClick={() => drop(at)} aria-label={`Take the picture off ${alt}`} className="grid size-9 place-items-center rounded-full border border-current/40 bg-(--chip) text-(--chip-ink) hover:border-current"><Trash2 size={16} /></button>}
      </div>}
    </div>
  );
  const visit = (x: Project) => x.url && <p className="mt-4"><OutLink href={x.url}>{new URL(x.url).hostname.replace(/^www\./, "")}</OutLink></p>;
  const tech = (x: Project) => x.tech.length > 0 && <p className="mt-3 text-soft">Made with {x.tech.join(", ")}</p>;
  const skills = c.skills.length > 0 && c.skills.map((s, i) => <span key={s}><span className="whitespace-nowrap">{set ? <button type="button" data-at={`skill:${s}`} title={`Take out ${s}`} aria-label={`Take out ${s}`} onClick={() => set((p) => ({ ...p, skills: p.skills.filter((x) => x !== s) }))} className="rounded-sm hover:line-through focus-visible:line-through"><Flagged flag={flag(`skill:${s}`)}>{s}</Flagged></button> : s}{i < c.skills.length - 1 && ","}</span>{" "}</span>);
  const jobs = c.experience.map((x, i) => (
    <li key={x.claimId} className="group/row relative grid gap-x-10 gap-y-1 py-6 @2xl:grid-cols-[minmax(9rem,1fr)_minmax(0,3fr)]">
      <p className="tnum text-soft">{x.meta}</p>
      <div><h3 className="title-sm"><Flagged flag={flag(`work:${x.claimId}`)}>{x.title}</Flagged>{x.organisation && <span className="text-soft"> at {x.organisation}</span>}</h3>
        {(set || x.text) && <div className="mt-2 max-w-prose whitespace-pre-line">{words(`work:${x.claimId}`, x.text, `About ${x.title}`, (p, v) => ({ ...p, experience: put(p.experience, i, { ...p.experience[i]!, text: v }) }), { lines: true, max: 3000, placeholder: "What you did there." })}</div>}</div>
      {set && <Tools what={x.title} up={i ? () => set((p) => ({ ...p, experience: swap(p.experience, i, i - 1) })) : undefined} down={i < c.experience.length - 1 ? () => set((p) => ({ ...p, experience: swap(p.experience, i, i + 1) })) : undefined} out={() => set((p) => ({ ...p, experience: p.experience.filter((_, k) => k !== i) }))} />}
    </li>
  ));
  const certificates = c.certifications.map((x, i) => <li key={x.claimId} className="group/row relative py-3" data-at={`certificate:${x.claimId}`}><Flagged flag={flag(`certificate:${x.claimId}`)}>{x.url ? <OutLink href={x.url}>{x.title}</OutLink> : x.title}</Flagged>{x.organisation && <span className="text-soft">, {x.organisation}</span>}{set && <Tools what={x.title} out={() => set((p) => ({ ...p, certifications: p.certifications.filter((_, k) => k !== i) }))} />}</li>);
  const reach = [...(c.contact.showEmail && c.contact.email ? [<a key="email" href={`mailto:${c.contact.email}`} className="link [overflow-wrap:anywhere]">{c.contact.email}</a>] : []), ...c.contact.links.map((l) => <OutLink key={l} href={l}>{l.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "")}</OutLink>)];
  const Look = { folio: Folio, ledger: Ledger, studio: Studio }[template];
  return <article aria-label={c.name ? `${c.name}’s portfolio` : "Portfolio"} data-portfolio={template} className="portfolio @container min-h-full"><Look {...{ c, Name, name, headline, intro, text, tools, picture, visit, tech, skills, jobs, certificates, reach }} /></article>;
}
interface Parts { c: PortfolioContent; Name: "h1" | "h2"; name: ReactNode; headline: ReactNode; intro: ReactNode; text: (i: number) => ReactNode; tools: (i: number) => ReactNode; picture: (at: string, id: string | null, alt: string, className: string, offer?: boolean) => ReactNode; visit: (x: Project) => ReactNode; tech: (x: Project) => ReactNode; skills: ReactNode; jobs: ReactNode[]; certificates: ReactNode[]; reach: ReactNode[] }
const Contact = ({ reach, className }: { reach: ReactNode[]; className?: string }) => (reach.length ? <ul className={cx("grid gap-2", className)}>{reach.map((r, i) => <li key={i}>{r}</li>)}</ul> : null);
const H = ({ children, className }: { children: ReactNode; className?: string }) => <h2 className={cx("text-[clamp(1.5rem,3.4cqw,2.6rem)] leading-tight", className)}>{children}</h2>;

/** Big pictures, one project to a spread, with the words laid over the corner. */
function Folio({ c, Name, name, headline, intro, text, tools, picture, visit, tech, skills, jobs, certificates, reach }: Parts) {
  return (
    <>
      <header className="grid gap-x-12 gap-y-8 px-[max(1.25rem,6cqw)] pt-[max(3rem,8cqw)] pb-[max(3rem,7cqw)] @3xl:grid-cols-12">
        <Name className="text-[clamp(2.7rem,11.5cqw,10rem)] leading-[0.94] tracking-[-0.03em] @3xl:col-span-12">{name}</Name>
        <div className="grid content-start gap-6 @3xl:col-span-4">{headline && <p className="title">{headline}</p>}{picture("me", c.imageId, c.name || "you", "aspect-[4/5] max-w-64 rounded-[26px_26px_26px_4px]")}</div>
        {intro && <div className="max-w-[62ch] text-[1.12rem] leading-[1.7] whitespace-pre-line @3xl:col-span-7 @3xl:col-start-6">{intro}</div>}
      </header>
      {c.projects.length > 0 && <section aria-label="Projects" className="grid gap-[max(3.5rem,8cqw)] pb-[max(3.5rem,8cqw)]">{c.projects.map((x, i) => {
        const left = i % 2 === 0;
        return (
          <div key={x.id} className="group/row relative grid px-[max(1.25rem,6cqw)] @3xl:grid-cols-12">
            {picture(x.id, x.imageId, x.title, cx("aspect-[16/10] rounded-[34px_34px_34px_6px] @3xl:row-start-1 @3xl:col-span-9", left ? "@3xl:col-start-1" : "@3xl:col-start-4"), false)}
            <div className={cx("relative", x.imageId ? cx("glass-strong fold -mt-10 mx-3 p-6 @3xl:mx-0 @3xl:row-start-1 @3xl:mt-0 @3xl:self-end @3xl:translate-y-10 @3xl:p-9", left ? "@3xl:col-span-5 @3xl:col-start-8" : "@3xl:col-span-5 @3xl:col-start-1") : "grid gap-x-12 gap-y-4 border-t border-line-strong pt-7 @3xl:col-span-12 @3xl:grid-cols-12")}>
              <div className={x.imageId ? "" : "@3xl:col-span-6"}><H>{x.title}</H>{!x.imageId && <>{tech(x)}{visit(x)}<div className="mt-4">{picture(x.id, null, x.title, "")}</div></>}</div>
              <div className={cx("whitespace-pre-line leading-[1.65]", x.imageId ? "mt-3" : "@3xl:col-span-6")}>{text(i)}</div>
              {x.imageId && <>{tech(x)}{visit(x)}</>}{tools(i)}
            </div>
          </div>
        );
      })}</section>}
      {jobs.length > 0 && <section className="px-[max(1.25rem,6cqw)] pb-[max(3rem,6cqw)]"><H>Where I’ve worked</H><ul className="mt-6 divide-y border-y">{jobs}</ul></section>}
      {(skills || certificates.length > 0) && <section className="grid gap-x-12 gap-y-10 px-[max(1.25rem,6cqw)] pb-[max(3.5rem,7cqw)] @3xl:grid-cols-12">
        {skills && <div className="@3xl:col-span-8"><H>What I work with</H><p className="mt-5 [font-family:var(--font-display)] text-[clamp(1.2rem,2.5cqw,1.9rem)] leading-[1.45] text-soft">{skills}</p></div>}
        {certificates.length > 0 && <div className="@3xl:col-span-4"><H>Certificates</H><ul className="mt-3 divide-y">{certificates}</ul></div>}</section>}
      {reach.length > 0 && <footer className="deep !rounded-none px-[max(1.25rem,6cqw)] py-[max(3rem,7cqw)]"><H className="!text-[clamp(1.9rem,6cqw,4.4rem)]">Get in touch</H><Contact reach={reach} className="mt-6 text-[1.1rem]" /></footer>}
    </>
  );
}
/** Quiet and typographic: who you are stays put on the left while the work runs past on the right. */
function Ledger({ c, Name, name, headline, intro, text, tools, picture, visit, tech, skills, jobs, certificates, reach }: Parts) {
  return (
    <div className="mx-auto grid max-w-[78rem] gap-x-[max(2rem,6cqw)] gap-y-14 px-[max(1.25rem,5cqw)] py-[max(2.5rem,6cqw)] @3xl:grid-cols-[minmax(14rem,1fr)_minmax(0,2.3fr)]">
      <header className="grid content-start gap-5 self-start @3xl:sticky @3xl:top-10">
        {picture("me", c.imageId, c.name || "you", "size-28 rounded-[20px_20px_20px_4px]")}
        <Name className="text-[clamp(2.1rem,4.4cqw,3.3rem)] leading-[1.05]">{name}</Name>
        {headline && <p className="text-[1.08rem]">{headline}</p>}{intro && <div className="max-w-prose whitespace-pre-line text-soft">{intro}</div>}
        <Contact reach={reach} className="mt-1 border-t pt-5" />
      </header>
      <div className="grid content-start gap-14">
        {c.projects.length > 0 && <section><H className="!text-[1.45rem]">Projects</H><ul className="mt-4 divide-y border-y">{c.projects.map((x, i) => (
          <li key={x.id} className={cx("group/row relative grid gap-x-8 gap-y-4 py-7", x.imageId && "@2xl:grid-cols-[minmax(0,1fr)_minmax(9rem,13rem)]")}>
            <div><h3 className="title">{x.title}</h3><div className="mt-2 max-w-prose whitespace-pre-line">{text(i)}</div>{tech(x)}{visit(x)}</div>
            {picture(x.id, x.imageId, x.title, "aspect-[4/3] self-start rounded-[16px_16px_16px_3px]")}{tools(i)}
          </li>
        ))}</ul></section>}
        {jobs.length > 0 && <section><H className="!text-[1.45rem]">Work</H><ul className="mt-4 divide-y border-y">{jobs}</ul></section>}
        {skills && <section><H className="!text-[1.45rem]">Skills</H><p className="mt-3 max-w-prose leading-[1.8]">{skills}</p></section>}
        {certificates.length > 0 && <section><H className="!text-[1.45rem]">Certificates</H><ul className="mt-2 divide-y">{certificates}</ul></section>}
      </div>
    </div>
  );
}
/** Dark wine, edge to edge, with uneven pairs of panels. */
function Studio({ c, Name, name, headline, intro, text, tools, picture, visit, tech, skills, jobs, certificates, reach }: Parts) {
  return (
    <>
      <header className={cx("relative grid content-end overflow-hidden px-[max(1.25rem,5cqw)] pt-24 pb-[max(2.5rem,6cqw)]", c.imageId ? "min-h-[min(82cqw,44rem)]" : "min-h-[min(60cqw,34rem)] bg-[radial-gradient(90%_120%_at_92%_0%,#6b1f37,transparent_70%)]")}>
        {c.imageId ? <div className="absolute inset-y-0 right-0 w-full @3xl:w-3/5">{picture("me", c.imageId, c.name || "you", "h-full")}<div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-linear-to-t from-(--paper) via-[color-mix(in_oklab,var(--paper)_45%,transparent)] to-transparent @3xl:bg-linear-to-r" /></div> : <div className="relative mb-6">{picture("me", null, c.name || "you", "")}</div>}
        <div className="relative max-w-[60rem]"><Name className="text-[clamp(2.8rem,10cqw,8.5rem)] leading-[0.95] tracking-[-0.025em]">{name}</Name>{headline && <p className="title mt-5">{headline}</p>}{intro && <div className="mt-5 max-w-[56ch] whitespace-pre-line text-[1.08rem] leading-[1.7]">{intro}</div>}</div>
      </header>
      {c.projects.length > 0 && <section aria-label="Projects" className="grid gap-4 px-[max(0.75rem,2cqw)] pb-[max(3rem,7cqw)] @3xl:grid-cols-12">{c.projects.map((x, i) => {
        const wide = i % 4 === 0 || i % 4 === 3, alone = i === c.projects.length - 1 && i % 2 === 0;
        return (
          <div key={x.id} className={cx("group/row relative grid min-h-[24rem] content-end overflow-hidden rounded-[30px_30px_30px_5px] bg-linear-to-br from-[#5b1a30] to-[#2a0d18] @3xl:min-h-[30rem]", alone ? "@3xl:col-span-12" : wide ? "@3xl:col-span-7" : "@3xl:col-span-5")}>
            {x.imageId ? <div className="absolute inset-0">{picture(x.id, x.imageId, x.title, "h-full [&>div]:!top-3 [&>div]:!bottom-auto")}<div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-linear-to-t from-[#1c0a12] from-25% via-[#1c0a12e6] via-55% to-[#1c0a1233]" /></div> : <div className="absolute top-5 left-6">{picture(x.id, null, x.title, "")}</div>}
            <div className="relative p-7 @3xl:p-9"><H>{x.title}</H><div className="mt-3 max-w-[58ch] whitespace-pre-line leading-[1.6]">{text(i)}</div>{tech(x)}{visit(x)}{tools(i)}</div>
          </div>
        );
      })}</section>}
      <div className="grid gap-x-14 gap-y-12 px-[max(1.25rem,5cqw)] pb-[max(3.5rem,8cqw)] @3xl:grid-cols-12">
        {jobs.length > 0 && <section className="@3xl:col-span-7"><H>Work</H><ul className="mt-4 divide-y border-y">{jobs}</ul></section>}
        <div className="grid content-start gap-12 @3xl:col-span-5">{skills && <section><H>Skills</H><p className="mt-4 text-[1.08rem] leading-[1.8]">{skills}</p></section>}{certificates.length > 0 && <section><H>Certificates</H><ul className="mt-2 divide-y">{certificates}</ul></section>}{reach.length > 0 && <section><H>Get in touch</H><Contact reach={reach} className="mt-4" /></section>}</div>
      </div>
    </>
  );
}
