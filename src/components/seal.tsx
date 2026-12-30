import { cx } from "@/lib/format";

/** A wax seal's uneven edge, as a smooth closed curve. */
export function waxEdge(radius: number, seed = 0, points = 40): string {
  const p = Array.from({ length: points }, (_, i) => {
    const a = (i / points) * Math.PI * 2, r = radius * (0.94 + 0.035 * Math.sin(a * 5 + 0.6 + seed) + 0.025 * Math.sin(a * 9 + 2 + seed * 2));
    return [Math.cos(a) * r, Math.sin(a) * r] as const;
  });
  const at = (i: number) => p[(i + points) % points]!, n = (v: number) => v.toFixed(2);
  let d = `M${n(p[0]![0])} ${n(p[0]![1])}`;
  for (let i = 0; i < points; i++) {
    const [a, b, c, e] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    d += `C${n(b[0] + (c[0] - a[0]) / 6)} ${n(b[1] + (c[1] - a[1]) / 6)} ${n(c[0] - (e[0] - b[0]) / 6)} ${n(c[1] - (e[1] - b[1]) / 6)} ${n(c[0])} ${n(c[1])}`;
  }
  return `${d}Z`;
}
export const EDGE = waxEdge(48);
export const TICK = "M-15 1 L-4.5 12.5 L17 -12";

export function SealMark({ size = 30, className }: { size?: number; className?: string }) {
  return (
    <svg viewBox="-50 -50 100 100" width={size} height={size} className={className} aria-hidden="true">
      <path d={EDGE} fill="var(--seal-lit)" />
      <circle r="32" fill="none" stroke="#c99aa5" strokeWidth="2.4" />
      <path d={TICK} fill="none" stroke="#fff8ef" strokeWidth="7.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
/** Turns while something is really in progress. */
export const Working = ({ size = 18, className }: { size?: number; className?: string }) => (
  <svg viewBox="-50 -50 100 100" width={size} height={size} className={cx("shrink-0 motion-safe:animate-[spin-seal_1.6s_linear_infinite]", className)} aria-hidden="true">
    <path d={EDGE} fill="none" stroke="currentColor" strokeWidth="9" strokeOpacity=".28" />
    <path d={EDGE} fill="none" stroke="currentColor" strokeWidth="9" strokeLinecap="round" pathLength={100} strokeDasharray="26 74" />
  </svg>
);
