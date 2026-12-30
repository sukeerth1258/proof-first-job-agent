"use client";
import { X } from "lucide-react";
import { useState } from "react";
import { cx } from "@/lib/format";

/** Several short answers in one box. Enter or a comma adds one, Backspace takes the last one out. */
export function Tags({ id, value, onChange, placeholder, suggestions = [], max = 30, className }: { id: string; value: string[]; onChange: (v: string[]) => void; placeholder?: string; suggestions?: string[]; max?: number; className?: string }) {
  const [text, setText] = useState("");
  const add = (raw: string) => {
    const next = raw.split(",").map((s) => s.trim().slice(0, 80)).filter(Boolean).filter((s, i, a) => a.findIndex((x) => x.toLowerCase() === s.toLowerCase()) === i && !value.some((v) => v.toLowerCase() === s.toLowerCase()));
    if (next.length) onChange([...value, ...next].slice(0, max));
    setText("");
  };
  return (
    <div className={cx("field flex flex-wrap items-center gap-1.5 !p-2 has-[input:focus-visible]:outline-2 has-[input:focus-visible]:outline-offset-1 has-[input:focus-visible]:outline-(--ring)", className)}>
      {value.map((v) => <span key={v} className="small inline-flex items-center gap-1 rounded-full bg-accent py-0.5 pl-3 pr-1 text-on-accent">{v}<button type="button" aria-label={`Remove ${v}`} onClick={() => onChange(value.filter((x) => x !== v))} className="rounded-full p-1 hover:bg-[rgb(255_255_255/0.18)]"><X size={13} /></button></span>)}
      <input id={id} value={text} list={suggestions.length ? `${id}-list` : undefined} placeholder={value.length ? "" : placeholder} aria-describedby={`${id}-hint`} autoComplete="off"
        onChange={(e) => { const v = e.target.value; if (v.includes(",") || (suggestions.includes(v) && !(e.nativeEvent as InputEvent).inputType)) add(v); else setText(v); }} onBlur={() => add(text)}
        onKeyDown={(e) => { if (e.key === "Enter" && text.trim()) { e.preventDefault(); add(text); } else if (e.key === "Backspace" && !text && value.length) onChange(value.slice(0, -1)); }} className="min-w-32 flex-1 bg-transparent px-2 py-1 !outline-none" />
      {suggestions.length > 0 && <datalist id={`${id}-list`}>{suggestions.filter((s) => !value.includes(s)).map((s) => <option key={s} value={s} />)}</datalist>}
    </div>
  );
}
