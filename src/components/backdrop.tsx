"use client";
import { usePathname } from "next/navigation";
import { phaseOf } from "@/lib/nav";
import { EDGE } from "./seal";

/** Where the seal rests in each phase. It stays on the right, clear of headings, and moves only when you change phase. */
const REST = { home: [22, 1, -8], discover: [4, 0.94, 14], research: [34, 0.86, 48], prove: [66, 1.02, 82], act: [46, 1.12, 118], track: [84, 0.96, 150] } as const satisfies Record<string, [y: number, scale: number, turn: number]>;

export function Backdrop({ fixed }: { fixed?: keyof typeof REST }) {
  const path = usePathname(), [y, scale, turn] = REST[fixed ?? phaseOf(path)?.id ?? "home"];
  const wax = (id: string) => <><defs><radialGradient id={id} cx="34%" cy="26%" r="82%"><stop offset="0" stopColor="var(--seal-lit)" /><stop offset=".55" stopColor="var(--seal)" /><stop offset="1" stopColor="var(--burgundy)" /></radialGradient></defs><path d={EDGE} fill={`url(#${id})`} /><circle r="35" fill="none" stroke="var(--rose)" strokeOpacity=".42" strokeWidth=".55" /><circle r="33.4" fill="none" stroke="#210a12" strokeOpacity=".28" strokeWidth=".9" /></>;
  return (
    <div aria-hidden="true" className="no-print pointer-events-none">
      <div className="fixed inset-0 -z-10 overflow-hidden max-lg:hidden"><svg viewBox="-60 -60 120 120" className="absolute left-[94%] h-[min(58vw,58rem)] w-[min(58vw,58rem)] transition-[top,transform] duration-1000 ease-out" style={{ top: `${y}%`, transform: `translate(-50%,-50%) scale(${scale}) rotate(${turn}deg)` }}>{wax("wax-wide")}</svg></div>
      {/* Smaller screens have no empty margin for it, so it hangs from the top edge and scrolls away with the page. */}
      <div className="absolute inset-x-0 top-0 -z-10 h-[5.9rem] overflow-x-clip lg:hidden"><svg viewBox="-46 -46 92 92" className="absolute right-[-12%] bottom-0 h-[62vw] w-[62vw]" style={{ transform: `rotate(${turn}deg)` }}>{wax("wax-small")}</svg></div>
    </div>
  );
}
