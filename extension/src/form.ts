import { slotFor, type Slot } from "@/lib/form-map";
import type { FieldReport, Match } from "./messages";

/** Reads and fills employer application forms. It never presses anything, and never answers personal or legal questions. */
type Kind = "text" | "textarea" | "select" | "combobox" | "choices" | "file";
export interface Field { el: HTMLElement; name: string; label: string; kind: Kind; required: boolean; choices: { el: HTMLElement; label: string }[] }
export interface Filled extends FieldReport { why: string; required: boolean; el: HTMLElement }

const clean = (s: string | null | undefined) => (s ?? "").replace(/[*✱]/g, " ").replace(/\s+/g, " ").trim();
const same = (a: string, b: string) => clean(a).toLowerCase() === clean(b).toLowerCase();
const seen = (el: Element) => { const r = el.getBoundingClientRect(), s = getComputedStyle(el); return r.width > 1 && r.height > 1 && s.visibility !== "hidden" && s.display !== "none"; };
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function until<T>(get: () => T | null | undefined | false, ms = 1500): Promise<T | null> {
  for (const end = Date.now() + ms; Date.now() < end; await wait(40)) { const v = get(); if (v) return v; }
  return null;
}
/** A label's own words, without the menus, buttons and hidden messages some sites nest inside it. */
function words(el: Element | null | undefined): string {
  if (!el) return "";
  const own = el.cloneNode(true) as Element;
  // Copies have no layout, so hidden parts are found on the original.
  const all = [...el.querySelectorAll("*")], copies = [...own.querySelectorAll("*")];
  all.forEach((x, i) => { if (x.matches("select, button, textarea, input, ul, ol, script, style, svg, [role=listbox], [role=alert], [aria-hidden=true]") || getComputedStyle(x).display === "none") copies[i]!.remove(); });
  return clean(own.textContent);
}
const BLOCK = ".application-question, .ashby-application-form-field-entry, [data-field-path], fieldset, [role=group][aria-labelledby]";
const TITLE = ":scope > legend, .application-label .text, .application-label, .ashby-application-form-question-title, .upload-label, .question-title, label";

function labelOf(el: HTMLElement, group: boolean): string {
  const doc = el.ownerDocument, by = (e: Element | null | undefined) => (e?.getAttribute("aria-labelledby") ?? "").split(/\s+/).map((id) => id && words(doc.getElementById(id))).filter(Boolean).join(" ");
  const block = el.closest<HTMLElement>(BLOCK), title = words(block?.querySelector(TITLE));
  if (group) return clean(by(block) || title || "");
  return clean(by(el) || words((el as HTMLInputElement).labels?.[0]) || el.getAttribute("aria-label") || title || el.getAttribute("placeholder"));
}
export function findForm(doc: Document): HTMLElement | null {
  return doc.querySelector<HTMLElement>("form#application-form, form#application_form, .ashby-application-form-container") ?? [...doc.querySelectorAll<HTMLElement>("form")].find((f) => f.querySelector("input[type=file]")) ?? null;
}
/** The button a person would press. Lever also keeps a hidden one for its CAPTCHA, which isn't it. */
export const submitButton = (doc: Document): HTMLElement | null => {
  const form = findForm(doc) ?? doc.body;
  return ["#btn-submit, [data-qa=btn-submit], .ashby-application-form-submit-button, #submit_app", "button[type=submit], input[type=submit]"].flatMap((q) => [...form.querySelectorAll<HTMLElement>(q)]).find(seen) ?? null;
};
export function findFields(form: HTMLElement): Field[] {
  const out: Field[] = [], done = new Set<string>();
  const required = (el: HTMLElement, label: Element | null) => (el as HTMLInputElement).required || el.getAttribute("aria-required") === "true" || /[*✱]/.test(label?.textContent ?? "");
  for (const el of form.querySelectorAll<HTMLElement>("input, textarea, select")) {
    const i = el as HTMLInputElement, type = i.type, name = i.name || i.id, block = el.closest(BLOCK);
    if (i.disabled || ["hidden", "submit", "button", "password", "search", "image", "reset"].includes(type) || el.getAttribute("aria-hidden") === "true") continue;
    if (type === "file") { out.push({ el, name, label: labelOf(el, true) || labelOf(el, false), kind: "file", required: required(el, block?.querySelector(TITLE) ?? null), choices: [] }); continue; }
    // Boxes nobody can see are there to catch robots, or belong to an answer that hasn't been opened.
    if (!seen(el) && el.getAttribute("role") !== "combobox" && !(type === "radio" || type === "checkbox")) continue;
    if (type === "radio" || type === "checkbox") {
      const key = name || String(out.length);
      if (done.has(key)) continue;
      done.add(key);
      const set = [...form.querySelectorAll<HTMLInputElement>(`input[type=${type}]`)].filter((x) => (x.name || x.id) === name);
      if (!set.some((x) => seen(x) || (x.labels?.[0] && seen(x.labels[0])))) continue;
      out.push({ el, name, label: set.length === 1 ? words(i.labels?.[0]) || labelOf(el, true) : labelOf(el, true), kind: "choices", required: required(el, block?.querySelector(TITLE) ?? null), choices: set.map((x) => ({ el: x, label: words(x.labels?.[0]) || words(x.closest("label, li")) || x.value })) });
      continue;
    }
    out.push({ el, name, label: labelOf(el, false), kind: el.getAttribute("role") === "combobox" ? "combobox" : el.tagName === "SELECT" ? "select" : el.tagName === "TEXTAREA" ? "textarea" : "text", required: required(el, i.labels?.[0] ?? null), choices: [] });
  }
  // Ashby draws yes-or-no questions as a pair of buttons.
  for (const block of form.querySelectorAll<HTMLElement>(".ashby-application-form-field-entry")) {
    const pair = [...block.querySelectorAll<HTMLElement>("button")].filter((b) => /^(yes|no)$/i.test(clean(b.textContent)));
    if (pair.length === 2) { const k = out.findIndex((f) => block.contains(f.el)); if (k >= 0) out.splice(k, 1); out.push({ el: pair[0]!, name: block.dataset.fieldPath ?? "", label: words(block.querySelector(TITLE)), kind: "choices", required: /[*✱]/.test(block.textContent ?? "") || !!block.querySelector("[class*=required]"), choices: pair.map((b) => ({ el: b, label: clean(b.textContent) })) }); }
  }
  return out;
}

function type(el: HTMLElement, v: string) {
  el.focus();
  (el as HTMLInputElement).value = v;
  for (const e of ["input", "change"]) el.dispatchEvent(new Event(e, { bubbles: true }));
  el.blur();
}
async function choose(input: HTMLInputElement, text: string): Promise<boolean> {
  const shell = input.closest<HTMLElement>(".select__container, .select-shell, .ashby-application-form-field-entry") ?? input.parentElement!;
  (input.closest(".select__control") ?? input).dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true, button: 0 }));
  input.focus();
  const listed = () => { const id = input.getAttribute("aria-controls") ?? input.getAttribute("aria-owns"); return [...((id && input.ownerDocument.getElementById(id)) || shell).querySelectorAll<HTMLElement>("[role=option]")]; };
  const hit = await until(() => listed().find((o) => same(o.textContent ?? "", text)));
  if (!hit) { input.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); input.blur(); return false; }
  hit.click();
  return !!(await until(() => same(shell.querySelector(".select__single-value")?.textContent ?? input.value, text)));
}
async function put(f: Field, value: string): Promise<true | string> {
  const el = f.el as HTMLInputElement;
  if (f.kind === "select") {
    const s = f.el as unknown as HTMLSelectElement, o = [...s.options].find((x) => same(x.text, value) || x.value === value);
    if (!o) return "Your answer isn't in the list";
    s.value = o.value; s.dispatchEvent(new Event("input", { bubbles: true })); s.dispatchEvent(new Event("change", { bubbles: true }));
    return true;
  }
  if (f.kind === "combobox") return (await choose(el, value)) || "Pick this one from the list";
  if (f.kind === "choices") {
    const wanted = value.split("\n"), hits = f.choices.filter((c) => wanted.some((w) => same(c.label, w) || (c.el as HTMLInputElement).value === w));
    if (hits.length !== wanted.length) return "Your answer isn't one of the choices";
    for (const h of hits) if (!(h.el as HTMLInputElement).checked) h.el.click();
    return true;
  }
  if (el.maxLength > 0 && value.length > el.maxLength) return `Your answer is longer than the ${el.maxLength} characters allowed here`;
  type(el, value);
  // Sites tidy up what's typed, such as spaces in a phone number.
  const bare = (v: string) => v.replace(/[\s().-]/g, "").toLowerCase();
  return (!!el.value && bare(el.value) === bare(value)) || "This box didn't accept the answer";
}
export function attach(el: HTMLInputElement, file: File) {
  const dt = new DataTransfer();
  dt.items.add(file);
  el.files = dt.files;
  el.dispatchEvent(new Event("change", { bubbles: true }));
}
const answered = (f: Field) => f.kind === "choices" ? f.choices.some((c) => (c.el as HTMLInputElement).checked) : f.kind === "combobox" ? !!f.el.closest(".select__container")?.querySelector(".select__single-value") : f.kind === "file" ? !!(f.el as HTMLInputElement).files?.length : !!(f.el as HTMLInputElement).value;

function personal(slot: Slot, m: Match): string | null {
  const [first = "", ...rest] = m.applicant.name.trim().split(/\s+/);
  const by: Partial<Record<Slot, string | null>> = { first_name: first, preferred_name: first, last_name: rest.join(" "), full_name: m.applicant.name, email: m.applicant.email, phone: m.applicant.phone, linkedin: m.applicant.linkedin, github: m.applicant.github, portfolio: m.applicant.portfolio, location: m.applicant.location };
  return by[slot] || null;
}
export async function fillForm(form: HTMLElement, m: Match, file: (k: "resume" | "cover_letter") => Promise<File>): Promise<Filled[]> {
  const out: Filled[] = [];
  for (const f of findFields(form)) {
    const push = (status: Filled["status"], why = "") => out.push({ label: f.label || f.name || "Unlabelled box", status, why, required: f.required, el: f.el });
    const slot = slotFor({ name: f.name, label: f.label, type: f.kind === "file" ? "file" : "text" });
    if (slot === "sensitive" || /^(eeo|surveysResponses|demographic)|gender|pronoun|veteran|disab|ethnic|\brace\b/i.test(f.name)) { push("left", "A personal question. It's yours to answer, or skip."); continue; }
    if (slot === "consent") { push("left", "Read the wording, then decide for yourself."); continue; }
    if (answered(f)) { push("left", "Already has an answer, so it was left alone."); continue; }
    const a = m.answers.find((x) => x.name && (x.name === f.name || x.name === f.el.id || `${x.name}[]` === f.name)) ?? m.answers.find((x) => f.label && same(x.label, f.label));
    try {
      if (f.kind === "file") {
        if (slot !== "resume" && slot !== "cover_letter") { push("left", "Attach this file yourself."); continue; }
        if (slot === "cover_letter" && !m.hasLetter) { push("left", "Your approved application has no cover letter."); continue; }
        attach(f.el as HTMLInputElement, await file(slot));
        push("filled");
        continue;
      }
      const value = a?.shown ?? (slot === "cover_letter" ? m.letterText : f.kind === "combobox" && slot === "location" ? null : personal(slot, m));
      if (!value) { push("left", a ? "You left this one for the form." : slot === "location" ? "Pick your city from the list." : "Not in what you approved."); continue; }
      const r = await put(f, value);
      if (r === true) push("filled"); else if (slot === "location") push("left", "Pick your city from the list."); else push("failed", r);
    } catch (e) { push("failed", (e as Error).message); }
  }
  return out;
}
/** Boxes the page still wants filled. */
export const missing = (form: HTMLElement) => findFields(form).filter((f) => f.required && !answered(f) && !(f.kind === "file" && f.el.closest("[role=group], .application-question")?.querySelector(".file-upload__filename, .resume-upload-success")));

const THANKS = /thank(?:s| you) for (?:applying|your application|your interest|submitting)|application (?:has been |was |is )?(?:successfully )?(?:submitted|received|sent)|we(?:'ve| have) received your application/i;
/** The words the employer's own page used, or null if it hasn't confirmed anything. */
export function confirmation(url: string, doc: Document): string | null {
  const path = new URL(url).pathname, box = doc.querySelector<HTMLElement>(".ashby-application-form-success-container, #application_confirmation, .application-confirmation, .confirmation");
  const text = clean((box && seen(box) ? box : doc.querySelector<HTMLElement>("main, #content, #main, .content") ?? doc.body).innerText).slice(0, 4000);
  const said = text.match(THANKS);
  if (submitButton(doc)) return null;
  if (!said && !/\/(?:confirmation|thanks)\/?$/.test(path) && !box) return null;
  const at = said?.index ?? 0;
  return `“${text.slice(at, at + 160).trim() || "Confirmation page"}”`;
}
export const formErrors = (form: HTMLElement) => [...form.querySelectorAll<HTMLElement>("[aria-invalid=true], .field-error, .ashby-application-form-error, .error-message")].filter(seen).length;
