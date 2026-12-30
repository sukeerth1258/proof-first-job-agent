"use client";
import { Bell, CircleUserRound, Compass, OctagonX, PenLine, Route, Search, Stamp, Telescope, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { signOut } from "@/app/(auth)/actions";
import { cx } from "@/lib/format";
import { owns, PHASES, phaseOf, YOU, type NavPage, type Phase } from "@/lib/nav";
import { rpc } from "@/lib/rpc";
import type { Notice } from "@/server/services/account";
import { Backdrop } from "./backdrop";
import { Popup, Sheet } from "./dialog";
import { SealMark } from "./seal";
import { ThemeSwitch } from "./theme";
import { useAct } from "./toast";
import { Button, buttonClass } from "./ui";
import { When } from "./when";

const ICON: Record<Phase["id"], LucideIcon> = { discover: Compass, research: Telescope, prove: PenLine, act: Stamp, track: Route };
export interface ShellData { name: string; email: string; admin: boolean; notices: Notice[]; stop: { mine: boolean; everyone: boolean }; waiting: number }

export function Shell({ data, children }: { data: ShellData; children: ReactNode }) {
  const path = usePathname(), phase = phaseOf(path), [palette, setPalette] = useState(false), [sheet, setSheet] = useState<Phase | null>(null);
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); setPalette((p) => !p); } };
    addEventListener("keydown", key);
    return () => removeEventListener("keydown", key);
  }, []);
  return (
    <div className="relative isolate min-h-dvh">
      <Backdrop />
      <a href="#main" className="sr-only z-50 rounded-full bg-accent px-5 py-3 font-semibold text-on-accent focus:not-sr-only focus:fixed focus:left-4 focus:top-4">Skip to the page</a>
      <header className="no-print sticky top-0 z-40 px-2.5 pt-2.5 md:px-5 md:pt-4">
        <div className="glass-strong rounded-[22px_22px_22px_5px]">
          <div className="flex items-center gap-1 px-2.5 py-1.5 md:gap-3 md:px-4">
            <Link href="/dashboard" aria-current={path === "/dashboard" ? "page" : undefined} className="mr-1 flex items-center gap-2.5 rounded-full py-1.5 pr-3 pl-1 font-display text-[1.2rem] leading-none hover:bg-wash"><SealMark size={32} /><span className="max-lg:sr-only">Proof First</span></Link>
            <span className="truncate font-semibold md:hidden">{[...PHASES.flatMap((p) => p.pages), ...YOU].find((p) => owns(p.href, path))?.name ?? (path === "/dashboard" ? "Today" : "")}</span>
            <nav aria-label="Main" className="max-md:hidden"><ul className="flex">{PHASES.map((p) => <li key={p.id}><Link href={p.pages[0]!.href} aria-current={p === phase ? "true" : undefined} className={cx("relative block rounded-full px-3 py-2.5 font-semibold transition-colors lg:px-4", p === phase ? "bg-accent text-on-accent" : "text-soft hover:text-ink")}>{p.name}{p.id === "act" && data.waiting > 0 && <><span aria-hidden="true" className={cx("tnum ml-2 inline-grid min-w-5 place-items-center rounded-full px-1.5 text-[0.78rem] leading-5", p === phase ? "bg-on-accent text-accent" : "bg-accent text-on-accent")}>{data.waiting}</span><span className="sr-only">, {data.waiting} waiting for you</span></>}</Link></li>)}</ul></nav>
            <div className="ml-auto flex items-center">
              <button type="button" onClick={() => setPalette(true)} className={buttonClass({ tone: "quiet", size: "icon" }, "lg:w-auto lg:gap-2.5 lg:px-4 lg:text-soft")}><Search size={19} /><span className="small max-lg:sr-only">Go to<span className="sr-only"> any page</span></span><kbd className="small rounded-md border border-line-strong px-1.5 font-sans max-lg:hidden">Ctrl K</kbd></button>
              <Notices list={data.notices} />
              <Account data={data} />
            </div>
          </div>
          {phase && (
            <nav aria-label={phase.name} className="border-t px-2.5 max-md:hidden md:px-4"><ul className="flex flex-wrap gap-x-1">{phase.pages.map((p) => { const on = owns(p.href, path); return <li key={p.href}><Link href={p.href} aria-current={on ? "page" : undefined} className={cx("small relative block px-3 py-2.5 transition-colors", on ? "font-semibold text-ink after:absolute after:inset-x-3 after:bottom-0 after:h-[3px] after:rounded-t-full after:bg-accent" : "text-soft hover:text-ink")}>{p.name}</Link></li>; })}</ul></nav>
          )}
        </div>
      </header>
      {(data.stop.mine || data.stop.everyone) && <Stopped everyone={data.stop.everyone} />}
      <main id="main" tabIndex={-1} className="mx-auto w-full max-w-[98rem] px-4 pt-8 pb-32 sm:px-7 md:pt-12 md:pb-24 lg:px-12">{children}</main>

      <nav aria-label="Main" className="no-print glass-strong fixed inset-x-0 bottom-0 z-40 rounded-t-[22px] border-x-0 border-b-0 pb-[env(safe-area-inset-bottom)] md:hidden">
        <ul className="grid grid-cols-5">{PHASES.map((p) => { const Icon = ICON[p.id], on = p === phase; return (
          <li key={p.id}><button type="button" aria-haspopup="dialog" aria-current={on ? "true" : undefined} onClick={() => setSheet(p)} className={cx("relative grid w-full justify-items-center gap-1 pt-2.5 pb-2 text-[0.8rem]", on ? "font-semibold text-ink" : "text-soft")}>
            <span className={cx("grid h-7 w-12 place-items-center rounded-full", on && "bg-accent text-on-accent")}><Icon size={20} aria-hidden="true" /></span>{p.short}{p.id === "act" && data.waiting > 0 && <span className="tnum absolute top-1 left-[calc(50%+0.6rem)] min-w-5 rounded-full bg-alarm px-1 text-center text-[0.72rem] leading-5 text-paper">{data.waiting}<span className="sr-only"> waiting for you</span></span>}</button></li>
        ); })}</ul>
      </nav>
      <Sheet open={!!sheet} onClose={() => setSheet(null)} title={sheet?.name ?? ""}>
        <ul className="-mx-2 grid">{sheet?.pages.map((p) => <li key={p.href}><Link href={p.href} onClick={() => setSheet(null)} aria-current={owns(p.href, path) ? "page" : undefined} className="block rounded-2xl px-4 py-3.5 hover:bg-wash aria-[current=page]:bg-wash"><span className="title-sm block">{p.name}</span><span className="small text-soft">{p.about}</span></Link></li>)}</ul>
      </Sheet>
      <Sheet open={palette} onClose={() => setPalette(false)} title="Go to">{<Palette admin={data.admin} close={() => setPalette(false)} />}</Sheet>
    </div>
  );
}

function Palette({ admin, close }: { admin: boolean; close: () => void }) {
  const [q, setQ] = useState(""), [at, setAt] = useState(0), router = useRouter(), id = useId(), list = useRef<HTMLUListElement>(null);
  const pages: NavPage[] = [{ href: "/dashboard", name: "Today", about: "What needs you now" }, ...PHASES.flatMap((p) => p.pages), ...YOU, ...(admin ? [{ href: "/admin", name: "Administration", about: "People, payments, sources and system health" }] : [])];
  const t = q.trim(), needle = t.toLowerCase(), hits = pages.filter((p) => !needle || `${p.name} ${p.about}`.toLowerCase().includes(needle));
  const search = t ? [{ href: `/jobs?q=${encodeURIComponent(t)}`, name: `Find jobs for “${t}”`, about: "Searches titles, skills and descriptions" }, { href: `/companies?q=${encodeURIComponent(t)}`, name: `Look up “${t}” in companies`, about: "" }, { href: `/contacts?q=${encodeURIComponent(t)}`, name: `Look up “${t}” in your contacts`, about: "" }] : [];
  const all = [...hits, ...search], active = Math.min(at, all.length - 1);
  const go = (p?: NavPage) => { if (!p) return; close(); router.push(p.href); };
  const move = (d: number) => { const n = (active + d + all.length) % all.length; setAt(n); list.current?.children[n]?.scrollIntoView({ block: "nearest" }); };
  return (
    <div className="grid gap-3">
      <input autoFocus value={q} onChange={(e) => { setQ(e.target.value); setAt(0); }} placeholder="A page, a job, a company or a person" aria-label="Search" role="combobox" aria-expanded="true" aria-controls={id} aria-activedescendant={all[active] ? `${id}-${active}` : undefined} autoComplete="off" className="field"
        onKeyDown={(e) => { if (e.key === "ArrowDown") { e.preventDefault(); move(1); } else if (e.key === "ArrowUp") { e.preventDefault(); move(-1); } else if (e.key === "Enter") { e.preventDefault(); go(all[active]); } }} />
      <ul ref={list} id={id} role="listbox" aria-label="Results" className="scroll-quiet -mx-2 max-h-[46dvh] overflow-y-auto">{all.map((p, i) => <li key={p.href} id={`${id}-${i}`} role="option" aria-selected={i === active} onPointerMove={() => setAt(i)} onClick={() => go(p)} className={cx("cursor-pointer rounded-xl px-4 py-2.5", i === active && "bg-wash")}><span className="font-semibold">{p.name}</span>{p.about && <span className="small block text-soft">{p.about}</span>}</li>)}</ul>
    </div>
  );
}

function Notices({ list }: { list: Notice[] }) {
  const unread = list.filter((n) => !n.read_at), [seen, setSeen] = useState<string[]>([]), left = unread.filter((n) => !seen.includes(n.id)).length, { act } = useAct();
  return (
    <Popup label={left ? `Notifications, ${left} new` : "Notifications"} trigger={<span className="relative"><Bell size={19} aria-hidden="true" />{left > 0 && <span className="absolute -top-1 -right-1 size-2.5 rounded-full border-2 border-paper bg-alarm" />}</span>}>
      {(close) => (
        <div>
          <div className="flex items-center justify-between px-3 pt-2 pb-1"><p className="title-sm">Notifications</p>{left > 0 && <Button size="sm" tone="quiet" onClick={() => { setSeen(unread.map((n) => n.id)); void act(() => rpc("notices.read", {})); }}>Mark all read</Button>}</div>
          {list.length === 0 && <p className="px-3 pb-3 text-soft">Nothing yet. When something finishes or needs you, it shows up here.</p>}
          <ul>{list.map((n) => { const fresh = !n.read_at && !seen.includes(n.id), body = <><span className={cx("block", fresh && "font-semibold")}>{fresh && <span className="sr-only">New: </span>}{n.title}</span>{n.body && <span className="small block text-soft">{n.body}</span>}<When at={n.created_at} className="small text-soft" /></>, cls = cx("block rounded-xl border-l-[3px] px-3 py-2.5", fresh ? "border-accent" : "border-transparent"); return <li key={n.id}>{n.href ? <Link href={n.href} className={cx(cls, "hover:bg-wash")} onClick={() => { close(); if (fresh) { setSeen((s) => [...s, n.id]); void rpc("notices.read", { ids: [n.id] }).catch(() => {}); } }}>{body}</Link> : <div className={cls}>{body}</div>}</li>; })}</ul>
        </div>
      )}
    </Popup>
  );
}
function Account({ data }: { data: ShellData }) {
  const { act, busy } = useAct();
  return (
    <Popup label="Your account" trigger={<CircleUserRound size={21} aria-hidden="true" />}>
      {(close) => (
        <div className="grid gap-2">
          <div className="px-3 pt-2"><p className="title-sm">{data.name || "Your account"}</p><p className="small truncate text-soft">{data.email}</p></div>
          <ul>{[...YOU, ...(data.admin ? [{ href: "/admin", name: "Administration" }] : [])].map((p) => <li key={p.href}><Link href={p.href} onClick={close} className="block rounded-xl px-3 py-2 hover:bg-wash">{p.name}</Link></li>)}</ul>
          <div className="px-3 py-1"><ThemeSwitch signedIn /></div>
          <div className="flex flex-wrap items-center gap-1 border-t px-1 pt-2">
            {!data.stop.mine && <Button size="sm" tone="quiet" busy={busy} icon={<OctagonX size={17} />} className="text-alarm" onClick={() => void act(() => rpc("stop.set", { on: true }), { done: () => ({ title: "Everything is paused", detail: "Nothing will be sent or submitted until you turn it back on." }), then: close })}>Stop everything</Button>}
            <form action={signOut} className="ml-auto"><button className={buttonClass({ tone: "quiet", size: "sm" })}>Sign out</button></form>
          </div>
        </div>
      )}
    </Popup>
  );
}
function Stopped({ everyone }: { everyone: boolean }) {
  const { act, busy } = useAct();
  return (
    <div role="status" className="deep mx-2.5 mt-2.5 flex flex-wrap items-center gap-x-5 gap-y-2 rounded-[18px_18px_18px_5px] px-5 py-3 md:mx-5">
      <OctagonX size={20} aria-hidden="true" />
      <p className="min-w-0 flex-1 basis-60">{everyone ? "Sending and submitting are paused for everyone while we look into something. You can still prepare and edit." : "You've stopped everything. Nothing will be sent or submitted."}</p>
      {!everyone && <Button size="sm" tone="solid" busy={busy} onClick={() => void act(() => rpc("stop.set", { on: false }), { done: "Turned back on" })}>Turn back on</Button>}
    </div>
  );
}
