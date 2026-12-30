import type { ReactNode } from "react";
import { cx } from "@/lib/format";

/** Loading shapes follow the page they stand in for, so nothing jumps when the real thing arrives. */
export const Bone = ({ className }: { className?: string }) => <span aria-hidden="true" className={cx("bone block", className)} />;
export const Loading = ({ children, what = "the page" }: { children: ReactNode; what?: string }) => <div aria-busy="true"><p className="sr-only" role="status">Loading {what}</p>{children}</div>;
export const HeadBones = ({ actions = 1 }: { actions?: number }) => (
  <div className="mb-8 grid gap-5 lg:mb-11 lg:max-w-[62vw] 2xl:max-w-[56rem]"><Bone className="h-[clamp(2.4rem,4.9vw,4.9rem)] w-[88%]" /><Bone className="h-[clamp(2.4rem,4.9vw,4.9rem)] w-[56%]" /><Bone className="h-5 w-[min(30rem,80%)]" /><div className="flex gap-2.5">{Array.from({ length: actions }, (_, i) => <Bone key={i} className="h-11 w-36 rounded-full" />)}</div></div>
);
export const RowBones = ({ rows = 6, pick = true, chips = 2 }: { rows?: number; pick?: boolean; chips?: number }) => (
  <div className="glass fold divide-y">{Array.from({ length: rows }, (_, i) => (
    <div key={i} className="flex items-center gap-5 px-5 py-5 sm:px-7">{pick && <Bone className="size-6 shrink-0" />}<div className="grid flex-1 gap-2.5"><Bone className={cx("h-6", ["w-3/5", "w-2/5", "w-1/2"][i % 3])} /><Bone className={cx("h-4", ["w-2/5", "w-1/2", "w-1/3"][i % 3])} /></div><div className="flex gap-2 max-sm:hidden">{Array.from({ length: chips }, (_, k) => <Bone key={k} className="h-6 w-24 rounded-full" />)}</div></div>
  ))}</div>
);
export const PaneBones = ({ lines = 5, className, title = true }: { lines?: number; className?: string; title?: boolean }) => (
  <div className={cx("glass fold grid content-start gap-3 p-5 sm:p-7", className)}>{title && <Bone className="mb-2 h-7 w-2/5" />}{Array.from({ length: lines }, (_, i) => <Bone key={i} className={cx("h-4", ["w-full", "w-11/12", "w-4/5", "w-3/5"][i % 4])} />)}</div>
);
/** A sheet of paper, for resumes and letters. */
export const PaperBones = ({ className }: { className?: string }) => (
  <div className={cx("grid content-start gap-3 bg-[#fffdf9] p-10 shadow-[0_30px_60px_-40px_var(--shade)]", className)}><span className="bone block h-9 w-1/2 bg-[#4a102514]" /><span className="bone mb-5 block h-4 w-2/3 bg-[#4a102514]" />{Array.from({ length: 16 }, (_, i) => <span key={i} className={cx("bone block h-3 bg-[#4a102510]", ["w-full", "w-11/12", "w-5/6", "w-2/5"][i % 4])} />)}</div>
);
