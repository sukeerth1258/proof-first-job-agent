import { confirmation, fillForm, findForm, formErrors, missing, submitButton, type Filled } from "./form";
import { ask, type Match } from "./messages";
import { h, holdButton, Panel, twoStep } from "./panel";

/** Runs on employer application pages. Quiet unless this page is a vacancy the person has approved. */
let panel: Panel | null = null, current: Match | null = null, sent = false, busy = false, watching = false;
const show = (...a: Parameters<Panel["show"]>) => { panel ??= new Panel(() => { panel = null; }); panel.show(...a); };
const problem = (e: unknown, m: Match, retry: () => void) => show(m.title, m.company, h("p", { className: "warn", textContent: (e as Error).message }), h("button", { className: "go", type: "button", textContent: "Try again", on: { click: retry } }));

async function getFile(m: Match, kind: "resume" | "cover_letter"): Promise<File> {
  const f = await ask<"file">({ do: "file", submissionId: m.id, kind });
  return new File([Uint8Array.from(atob(f.base64), (c) => c.charCodeAt(0))], f.name, { type: f.type });
}
function offer(m: Match) {
  show(m.title, m.company,
    h("p", { className: "note", textContent: `You approved this application. The helper can fill in your answers and attach your resume${m.hasLetter ? " and cover letter" : ""}. Nothing is sent until you say so.` }),
    h("button", { className: "go", type: "button", textContent: "Fill in this form", on: { click: (e) => { if (e.isTrusted) void fill(m); } } }));
}
async function fill(m: Match) {
  const form = findForm(document);
  if (!form) return show(m.title, m.company, h("p", { className: "warn", textContent: "The application form isn't on this page yet. Press the site's Apply button, then come back here." }), h("button", { className: "go", type: "button", textContent: "Look again", on: { click: () => void fill(m) } }));
  if (busy) return;
  busy = true;
  show(m.title, m.company, h("p", { className: "note", textContent: "Filling in what you approved." }));
  try {
    const done = await fillForm(form, m, (k) => getFile(m, k));
    await ask<"event">({ do: "event", submissionId: m.id, type: "form_filled", filled: done.map(({ label, status }) => ({ label: label.slice(0, 300), status })).slice(0, 200) });
    review(m, done);
  } catch (e) { problem(e, m, () => void fill(m)); } finally { busy = false; }
}
function review(m: Match, done: Filled[]) {
  const row = (f: Filled) => h("li", {}, h("button", { type: "button", on: { click: () => { f.el.scrollIntoView({ block: "center", behavior: matchMedia("(prefers-reduced-motion:reduce)").matches ? "auto" : "smooth" }); f.el.focus({ preventScroll: true }); } } },
    h("span", { textContent: f.status === "filled" ? "✓" : f.required ? "!" : "–", ariaHidden: "true" }), h("span", {}, f.label.slice(0, 140), f.why ? h("small", { textContent: f.required ? `Required. ${f.why}` : f.why }) : null)));
  const yours = done.filter((f) => f.status !== "filled").sort((a, b) => Number(b.required) - Number(a.required)), filled = done.filter((f) => f.status === "filled");
  const go = () => void submit(m);
  show(m.title, m.company,
    h("p", { className: "note", textContent: `${filled.length} filled in. ${yours.length ? `${yours.length} left for you.` : "Nothing left over."} Read the form through before you send it.` }),
    yours.length > 0 && h("ul", { ariaLabel: "Left for you" }, ...yours.map(row)),
    filled.length > 0 && h("details", {}, h("summary", { textContent: "What was filled in" }), h("ul", {}, ...filled.map(row))),
    holdButton(`Hold to send to ${m.company.slice(0, 40)}`, 1200, go),
    twoStep(`This sends your application to ${m.company}.`, "Yes, send it", go));
}
async function submit(m: Match) {
  const form = findForm(document), button = submitButton(document);
  if (!form || !button) return problem(new Error("The form's own submit button isn't on this page any more."), m, () => void fill(m));
  const gaps = missing(form);
  if (gaps.length) {
    gaps[0]!.el.scrollIntoView({ block: "center" });
    return show(m.title, m.company, h("p", { className: "warn", textContent: `Nothing was sent. The form still needs: ${gaps.map((g) => g.label || "an unlabelled box").join(", ").slice(0, 400)}.` }), holdButton("Hold to try again", 1200, () => void submit(m)));
  }
  try {
    // The server checks that this vacancy is still approved before the button is pressed.
    await ask<"event">({ do: "event", submissionId: m.id, type: "submit_pressed", title: m.title, company: m.company });
  } catch (e) { return problem(e, m, () => void submit(m)); }
  sent = true;
  waiting(m);
  button.click();
}
function waiting(m: Pick<Match, "id" | "title" | "company">) {
  show(m.title, m.company, h("p", { className: "note", textContent: "Waiting for the employer's site to confirm. If it asks you to prove you're a person, do that now." }));
  if (watching) return;
  watching = true;
  let warned = false;
  const started = Date.now(), timer = setInterval(async () => {
    const said = confirmation(location.href, document);
    if (said) {
      clearInterval(timer); watching = false;
      try {
        await ask<"event">({ do: "event", submissionId: m.id, type: "confirmed", detail: said });
        show(m.title, m.company, h("p", { className: "note", textContent: `Sent. The site said ${said}` }), h("p", { className: "note", textContent: "It's recorded in your tracker." }));
      } catch (e) { show(m.title, m.company, h("p", { className: "warn", textContent: `The site confirmed your application, but it couldn't be recorded: ${(e as Error).message} Mark it as sent in Proof First.` })); }
      return;
    }
    const form = findForm(document);
    if (form && Date.now() - started > 2500 && formErrors(form) && !warned) {
      warned = true;
      show(m.title, m.company, h("p", { className: "warn", textContent: "The form is showing errors, so it probably wasn't sent. Fix them, then send it again." }), current && holdButton("Hold to send again", 1200, () => void submit(current!)));
    }
    if (Date.now() - started > 180_000) {
      clearInterval(timer); watching = false;
      show(m.title, m.company, h("p", { className: "warn", textContent: "The site hasn't confirmed your application. Check the page. If it went through, mark it as sent in Proof First." }));
    }
  }, 500);
}

async function start() {
  const pending = await ask<"pending">({ do: "pending" }).catch(() => null);
  if (pending && (confirmation(location.href, document) || !findForm(document))) return waiting({ id: pending.submissionId, title: pending.title, company: pending.company });
  const found = await ask<"lookup">({ do: "lookup" }).catch(() => null);
  if (!found?.match) return;
  current = found.match;
  await ask<"event">({ do: "event", submissionId: current.id, type: "form_opened" }).catch(() => null);
  offer(current);
}
// If the person presses the site's own button, it still counts as sending.
document.addEventListener("click", (e) => {
  if (!e.isTrusted || !current || sent) return;
  const b = submitButton(document);
  if (!b || !e.composedPath().includes(b)) return;
  const m = current;
  void ask<"event">({ do: "event", submissionId: m.id, type: "submit_pressed", title: m.title, company: m.company }).then(() => waiting(m), () => null);
}, true);
// These sites change page without reloading.
let at = location.href;
setInterval(() => { if (location.href === at) return; at = location.href; if (!busy && !watching) { sent = false; current = null; panel?.close(); void start(); } }, 600);
void start();
