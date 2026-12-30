"use client";
import { useId, useRef, useState } from "react";
import { useUnsaved } from "@/components/poll";
import { useAct } from "@/components/toast";
import { Button, Pane, Tag, Textarea } from "@/components/ui";
import { cx } from "@/lib/format";
import type { PrepQuestion } from "@/lib/interview-bank";
import { rpc } from "@/lib/rpc";
import type { Feedback } from "@/server/services/interviews";

/** At an ordinary speaking pace, about 140 words a minute. */
const aloud = (t: string) => { const s = Math.round(((t.trim().match(/\S+/g)?.length ?? 0) / 140) * 6) * 10; return s < 10 ? null : s < 60 ? `About ${s} seconds, said aloud` : `About ${Math.round(s / 30) / 2} minute${s < 75 ? "" : "s"}, said aloud`; };

/** One question at a time, as it would be in the room. */
export function Practice({ id, questions, answered, names, claude }: { id: string; questions: PrepQuestion[]; answered: string[]; names: Record<string, string>; claude: boolean }) {
  const { act, busy } = useAct(), box = useId(), head = useRef<HTMLHeadingElement>(null), done = new Set(answered);
  const [at, setAt] = useState(() => Math.max(0, questions.findIndex((q) => !answered.includes(q.question)))), [text, setText] = useState(""), [result, setResult] = useState<{ feedback: Feedback | null } | null>(null);
  const q = questions[at], use = q?.claimIds.map((c) => names[c]).filter(Boolean) ?? [], length = aloud(text);
  useUnsaved(!!text.trim() && !result);
  const go = (n: number) => { setAt(n); setText(""); setResult(null); requestAnimationFrame(() => head.current?.focus()); };
  const send = (useClaude: boolean) => act(() => rpc("interviews.practise", { id, question: q!.question, answer: text.trim(), useClaude }), { working: useClaude ? "Reading your answer" : undefined, done: useClaude ? "Your feedback is ready" : "Answer kept", then: setResult });
  return (
    <Pane level="deep" aria-label="Practice" className="grid gap-6 lg:p-10">
      <ol className="flex flex-wrap gap-0.5" aria-label="Questions">{questions.map((x, n) => <li key={x.question}><button type="button" onClick={() => go(n)} disabled={busy} aria-current={n === at ? "step" : undefined} aria-label={`Question ${n + 1}${done.has(x.question) ? ", answered" : ""}`} className="grid size-7 place-items-center rounded-full"><span className={cx("size-2.5 rounded-full border border-current", done.has(x.question) && "bg-current", n === at && "outline-2 outline-offset-3 outline-gold")} /></button></li>)}</ol>
      {!q ? <div className="grid gap-4"><h2 ref={head} tabIndex={-1} className="display-2">That’s all of them.</h2><p className="text-soft">You’ve answered {questions.filter((x) => done.has(x.question)).length} of {questions.length}. Your answers are kept below.</p><div><Button tone="solid" onClick={() => go(0)}>Go through them again</Button></div></div> : <>
        <div><p className="text-soft">Question {at + 1} of {questions.length}</p><h2 ref={head} tabIndex={-1} className="display-2 mt-1">{q.question}</h2>{use.length > 0 && <p className="mt-4 flex flex-wrap items-center gap-2"><span className="text-soft">You could talk about</span>{use.map((t) => <Tag key={t}>{t}</Tag>)}</p>}<details className="mt-3"><summary className="link w-fit">What a good answer covers</summary><p className="mt-2 max-w-prose">{q.hint}</p></details></div>
        {result ? <div className="grid gap-5"><p className="max-w-prose whitespace-pre-wrap text-soft [overflow-wrap:anywhere]">{text}</p>{result.feedback ? <AnswerView f={result.feedback} /> : <p>Your answer is kept below.</p>}<div className="flex flex-wrap gap-2.5"><Button tone="solid" onClick={() => go(at + 1)}>{at + 1 < questions.length ? "Next question" : "Finish"}</Button><Button tone="quiet" onClick={() => setResult(null)}>Try it again</Button></div></div>
          : <form className="grid gap-3" onSubmit={(e) => { e.preventDefault(); void send(claude); }}><label htmlFor={box} className="font-semibold">Your answer</label><Textarea id={box} rows={7} maxLength={8000} value={text} disabled={busy} onChange={(e) => setText(e.target.value)} placeholder="Write it the way you’d say it" /><p className="small min-h-[1.5em] text-soft">{length}</p>
            <div className="flex flex-wrap items-center gap-2.5">{claude && <Button type="submit" tone="solid" busy={busy} disabled={!text.trim()}>Get feedback</Button>}<Button tone={claude ? "soft" : "solid"} disabled={busy || !text.trim()} onClick={() => void send(false)}>Keep my answer</Button><Button tone="quiet" disabled={busy} onClick={() => go(at + 1)}>Skip</Button></div>{claude && <p className="small text-soft">Feedback comes from Claude and uses one document credit.</p>}</form>}
      </>}
    </Pane>
  );
}
export function AnswerView({ f }: { f: Feedback }) {
  return <div className="grid gap-4">{([["What works", f.works], ["What would make it better", f.improve], ["Not in your proof vault, so be sure it’s right", f.unsupported]] as const).map(([t, l]) => l.length > 0 && <div key={t}><p className="font-semibold">{t}</p><ul className="mt-1 list-disc space-y-1 pl-5">{l.map((x) => <li key={x}>{x}</li>)}</ul></div>)}<p className="small text-soft">The structure is {f.structure}.</p></div>;
}
