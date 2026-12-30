"use client";
import { Monitor, Moon, Sun } from "lucide-react";
import { useId, useSyncExternalStore } from "react";
import { cx } from "@/lib/format";
import { rpc } from "@/lib/rpc";

export const THEMES = ["light", "dark", "system"] as const;
export type Theme = (typeof THEMES)[number];
const LOOK = { light: ["Light", Sun], dark: ["Dark", Moon], system: ["Match device", Monitor] } as const;

const listen = (f: () => void) => { const o = new MutationObserver(f); o.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] }); return () => o.disconnect(); };
export const useTheme = (): Theme => useSyncExternalStore(listen, () => (document.documentElement.dataset.theme as Theme) ?? "system", () => "system");

/** The new theme spreads out from wherever it was chosen. */
export function changeTheme(theme: Theme, at: { x: number; y: number }) {
  const root = document.documentElement;
  const set = () => { root.dataset.theme = theme; document.cookie = `theme=${theme};path=/;max-age=31536000;samesite=lax${location.protocol === "https:" ? ";secure" : ""}`; };
  if (!document.startViewTransition || matchMedia("(prefers-reduced-motion: reduce)").matches) return set();
  const r = Math.hypot(Math.max(at.x, innerWidth - at.x), Math.max(at.y, innerHeight - at.y));
  document.startViewTransition(set).ready.then(() => root.animate({ clipPath: [`circle(0 at ${at.x}px ${at.y}px)`, `circle(${r}px at ${at.x}px ${at.y}px)`] }, { duration: 560, easing: "cubic-bezier(.22,.8,.24,1)", pseudoElement: "::view-transition-new(root)" }), () => {});
}
export function ThemeSwitch({ signedIn, labels, className }: { signedIn?: boolean; labels?: boolean; className?: string }) {
  const theme = useTheme(), name = useId();
  return (
    <fieldset className={cx("inline-flex rounded-full border border-line-strong bg-glass-strong p-1", className)}>
      <legend className="sr-only">Theme</legend>
      {THEMES.map((t) => {
        const [label, Icon] = LOOK[t];
        return (
          <label key={t} title={label} className="flex cursor-pointer items-center gap-2 rounded-full px-3 py-1.5 text-soft transition-colors hover:text-ink has-checked:bg-accent has-checked:text-on-accent has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-(--ring)">
            <input type="radio" name={name} value={t} checked={theme === t} className="sr-only" onChange={(e) => {
              const b = e.currentTarget.parentElement!.getBoundingClientRect();
              changeTheme(t, { x: b.left + b.width / 2, y: b.top + b.height / 2 });
              // The cookie already holds it here. This carries it to the person's other devices.
              if (signedIn) void rpc("theme.set", { theme: t }).catch(() => {});
            }} />
            <Icon size={17} aria-hidden="true" /><span className={labels ? "small font-semibold" : "sr-only"}>{label}</span>
          </label>
        );
      })}
    </fieldset>
  );
}
