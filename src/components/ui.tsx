import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";
import { cx } from "@/lib/format";
import { Working } from "./seal";

const TONE = {
  solid: "bg-accent text-on-accent hover:bg-accent-press shadow-[0_14px_26px_-18px_var(--shade)]",
  soft: "border border-line-strong bg-glass-strong text-ink hover:border-current",
  quiet: "text-ink hover:bg-wash",
  alarm: "border border-current text-alarm hover:bg-wash",
};
const SIZE = { md: "min-h-11 px-5 py-2.5", sm: "min-h-9 px-3.5 py-1.5 text-[0.92rem]", icon: "size-11 justify-center", "icon-sm": "size-9 justify-center" };
export interface Look { tone?: keyof typeof TONE; size?: keyof typeof SIZE; icon?: ReactNode }
export const buttonClass = ({ tone = "soft", size = "md" }: Look, extra?: string) =>
  cx("inline-flex shrink-0 items-center gap-2 rounded-full font-semibold leading-tight transition-[background-color,border-color,color,opacity] duration-150 focus-visible:rounded-full disabled:cursor-default disabled:opacity-50 [&_svg]:shrink-0", TONE[tone], SIZE[size], extra);

export function Button({ tone, size, icon, busy, className, children, disabled, type = "button", ...rest }: ComponentProps<"button"> & Look & { busy?: boolean }) {
  return <button type={type} disabled={disabled || busy} aria-busy={busy || undefined} className={buttonClass({ tone, size }, className)} {...rest}>{busy ? <Working /> : icon}{children}</button>;
}
export function ButtonLink({ tone, size, icon, className, children, ...rest }: ComponentProps<typeof Link> & Look) {
  return <Link className={buttonClass({ tone, size }, className as string)} {...rest}>{icon}{children}</Link>;
}
/** Links that leave the site. Callers pass addresses that have been through safeUrl. */
export function OutLink({ href, children, className, button }: { href: string | null | undefined; children: ReactNode; className?: string; button?: Look }) {
  if (!href || !/^https?:\/\//i.test(href)) return <span className={className}>{children}</span>;
  return <a href={href} target="_blank" rel="noreferrer nofollow" className={button ? buttonClass(button, className) : cx("link", className)}>{button?.icon}{children}<span className="sr-only"> (opens in a new tab)</span></a>;
}

/** The top of every page: what's true right now, in a sentence, and what to do about it. */
export function Masthead({ title, children, actions }: { title: string; children?: ReactNode; actions?: ReactNode }) {
  return (
    <header className="mb-8 grid gap-5 lg:mb-11 lg:max-w-[62vw] 2xl:max-w-[56rem]">
      <h1 className="display-1">{title}</h1>
      {children && <div className="max-w-[58ch] text-[1.08rem] text-soft">{children}</div>}
      {actions && <div className="flex flex-wrap items-center gap-2.5">{actions}</div>}
    </header>
  );
}
export function Pane({ level = "glass", className, ...rest }: ComponentProps<"section"> & { level?: "glass" | "glass-strong" | "deep" }) {
  return <section className={cx(level, "fold min-w-0 p-5 sm:p-7", className)} {...rest} />;
}
export function Heading({ children, aside, as: As = "h2", className }: { children: ReactNode; aside?: ReactNode; as?: "h2" | "h3"; className?: string }) {
  return <div className={cx("mb-4 flex flex-wrap items-baseline justify-between gap-x-5 gap-y-2", className)}><As className={As === "h2" ? "title" : "title-sm"}>{children}</As>{aside}</div>;
}
/** An empty place says what goes there and how to start. */
/** An email address that breaks before the @, never in the middle of a name. */
export function EmailText({ children }: { children: string }) { const at = children.lastIndexOf("@"); return at < 1 ? children : <>{children.slice(0, at)}<wbr />{children.slice(at)}</>; }
export function Empty({ title, children, action, className }: { title: string; children?: ReactNode; action?: ReactNode; className?: string }) {
  return <div className={cx("grid max-w-[52ch] gap-3 py-6", className)}><p className="title">{title}</p>{children && <div className="text-soft">{children}</div>}{action && <div className="flex flex-wrap gap-2.5 pt-1">{action}</div>}</div>;
}
export function Note({ tone = "plain", children, className, role }: { tone?: "plain" | "gold" | "alarm"; children: ReactNode; className?: string; role?: "alert" | "status" }) {
  return <div role={role} className={cx("rounded-[4px_14px_14px_4px] border-l-[3px] bg-wash px-4 py-3", tone === "gold" ? "border-gold" : tone === "alarm" ? "border-alarm text-alarm" : "border-line-strong", className)}>{children}</div>;
}
export const Tag = ({ children, tone = "plain", className }: { children: ReactNode; tone?: "plain" | "solid" | "dashed"; className?: string }) => (
  <span className={cx("small inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5", tone === "solid" ? "bg-accent text-on-accent" : tone === "dashed" ? "border border-dashed border-line-strong text-soft" : "bg-wash", className)}>{children}</span>
);
/** Label and value pairs, for facts. */
export function Facts({ rows, className }: { rows: [label: string, value: ReactNode][]; className?: string }) {
  return <dl className={cx("grid gap-x-6 gap-y-2.5 sm:grid-cols-[minmax(7rem,max-content)_1fr]", className)}>{rows.filter(([, v]) => v !== null && v !== undefined && v !== "").map(([k, v]) => <div key={k} className="contents"><dt className="text-soft max-sm:-mb-2">{k}</dt><dd className="min-w-0 break-words">{v}</dd></div>)}</dl>;
}

export function Field({ label, hint, error, children, className, id }: { label: string; hint?: ReactNode; error?: string | null; children: ReactNode; className?: string; id: string }) {
  return (
    <div className={cx("grid content-start gap-1.5", className)}>
      <label htmlFor={id} className="font-semibold">{label}</label>
      {hint && <p id={`${id}-hint`} className="small text-soft">{hint}</p>}
      {children}
      {error && <p id={`${id}-error`} className="small text-alarm">{error}</p>}
    </div>
  );
}
export const Input = ({ className, ...p }: ComponentProps<"input">) => <input className={cx("field", className)} {...p} />;
export const Textarea = ({ className, ...p }: ComponentProps<"textarea">) => <textarea className={cx("field scroll-quiet resize-y", className)} {...p} />;
export const Select = ({ className, ...p }: ComponentProps<"select">) => <select className={cx("field", className)} {...p} />;
export function Check({ label, hint, className, ...p }: ComponentProps<"input"> & { label: ReactNode; hint?: ReactNode }) {
  return (
    <label className={cx("grid cursor-pointer grid-cols-[1.35rem_1fr] items-start gap-3", className)}>
      <input type="checkbox" className="peer sr-only" {...p} />
      <span aria-hidden="true" className="mt-0.5 grid size-[1.35rem] place-items-center rounded-[7px_7px_7px_3px] border border-line-strong text-transparent transition-colors peer-checked:border-accent peer-checked:bg-accent peer-checked:text-on-accent peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-(--ring) peer-disabled:opacity-50"><svg viewBox="-20 -18 40 36" width="13" fill="none" stroke="currentColor" strokeWidth="7" strokeLinecap="round" strokeLinejoin="round"><path d="M-15 1 L-4.5 12.5 L17 -12" /></svg></span>
      <span>{label}{hint && <span className="small block text-soft">{hint}</span>}</span>
    </label>
  );
}
