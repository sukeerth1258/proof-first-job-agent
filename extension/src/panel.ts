declare const __TEST__: boolean;

const CSS = `
:host{all:initial;position:fixed;right:20px;bottom:20px;z-index:2147483647;font:15px/1.5 "Hanken Grotesk","Segoe UI",system-ui,sans-serif;color:#f4ebdd;-webkit-font-smoothing:antialiased}
*{box-sizing:border-box;margin:0}
.card{width:min(372px,calc(100vw - 40px));max-height:calc(100vh - 40px);display:flex;flex-direction:column;background:#3a0d1df2;border:1px solid #c99aa54d;border-radius:22px 22px 22px 6px;box-shadow:0 30px 70px -24px #21060fcc;backdrop-filter:blur(16px)}
header{display:flex;gap:12px;align-items:flex-start;padding:18px 18px 12px}
h2{font:400 20px/1.25 Marcellus,Georgia,serif;color:#fff8ef;overflow-wrap:anywhere}
header p{color:#e0c4c9;font-size:13.5px}
.x{margin-left:auto;background:none;border:0;color:#e0c4c9;font-size:22px;line-height:1;cursor:pointer;padding:4px 8px;border-radius:8px}
.x:hover{background:#ffffff1f}
.body{padding:0 18px 18px;overflow:auto;display:grid;gap:14px}
.note{color:#ecd9d0}
.warn{background:#b89a6829;border-left:3px solid #b89a68;padding:9px 12px;border-radius:4px 12px 12px 4px}
ul{list-style:none;padding:0;display:grid;gap:2px}
li button{all:unset;cursor:pointer;display:grid;grid-template-columns:20px 1fr;gap:8px;width:100%;padding:7px 8px;border-radius:10px;box-sizing:border-box}
li button:hover{background:#ffffff14}
li small{display:block;color:#e0c4c9;font-size:13px}
button:focus-visible,li button:focus-visible{outline:2px solid #e3c994;outline-offset:2px}
details summary{cursor:pointer;color:#e0c4c9;padding:4px 0}
.go{font:600 15px/1 inherit;font-family:inherit;border:0;border-radius:999px;padding:15px 20px;background:#f4ebdd;color:#4a1025;cursor:pointer}
.go:hover{background:#fff8ef}
.go[disabled]{opacity:.55;cursor:default}
.hold{position:relative;overflow:hidden;touch-action:none;user-select:none}
.hold i{position:absolute;inset:0;background:#b89a68;transform-origin:left;transform:scaleX(0)}
.hold span{position:relative}
.quiet{font:inherit;font-size:13.5px;background:none;border:0;color:#e0c4c9;text-decoration:underline;text-underline-offset:3px;cursor:pointer;padding:4px;justify-self:start}
@media (prefers-reduced-motion:reduce){.hold i{transition:none!important}}
`;
type Child = Node | string | null | false;
export function h<K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> & { on?: Record<string, (e: Event) => void> } = {}, ...kids: Child[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag), { on, ...rest } = props;
  Object.assign(el, rest);
  for (const [k, f] of Object.entries(on ?? {})) el.addEventListener(k, f as EventListener);
  el.append(...kids.filter((k): k is Node | string => !!k));
  return el;
}

export class Panel {
  private readonly root: ShadowRoot;
  private readonly timer: number;
  private readonly host = document.createElement("proof-first-helper");
  constructor(readonly onClose: () => void) {
    // Closed, so scripts on the employer's page can't read it or press its buttons.
    this.root = this.host.attachShadow({ mode: __TEST__ ? "open" : "closed" });
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(CSS);
    this.root.adoptedStyleSheets = [sheet];
    this.keep();
    // Some sites rebuild the whole page once it loads, which throws away anything added early.
    this.timer = window.setInterval(() => this.keep(), 300);
  }
  private keep() { if (!this.host.isConnected) document.documentElement.append(this.host); }
  show(title: string, sub: string, ...body: Child[]) {
    const status = h("div", { className: "body" }, ...body);
    this.root.replaceChildren(h("section", { className: "card", ariaLabel: "Proof First helper" }, h("header", {}, h("div", {}, h("h2", { textContent: title }), h("p", { textContent: sub })), h("button", { className: "x", textContent: "×", ariaLabel: "Close", on: { click: () => this.close() } })), status));
    status.setAttribute("role", "status");
  }
  close() { clearInterval(this.timer); this.host.remove(); this.onClose(); }
}

/** Press and hold to confirm. Only real presses count, so the page can't trigger it. */
export function holdButton(label: string, ms: number, done: () => void): HTMLElement {
  const bar = h("i"), text = h("span", { textContent: label });
  const b = h("button", { className: "go hold", type: "button" }, bar, text);
  let timer = 0;
  const start = (e: Event) => {
    if (!e.isTrusted || timer || b.disabled) return;
    bar.style.transition = `transform ${ms}ms linear`; bar.style.transform = "scaleX(1)"; text.textContent = "Keep holding";
    timer = window.setTimeout(() => { timer = 0; b.disabled = true; text.textContent = "Sending"; done(); }, ms);
  };
  const stop = () => { if (!timer) return; clearTimeout(timer); timer = 0; bar.style.transition = "transform 160ms ease-out"; bar.style.transform = "scaleX(0)"; text.textContent = label; };
  b.addEventListener("pointerdown", (e) => { if (e.button === 0) start(e); });
  for (const e of ["pointerup", "pointerleave", "pointercancel", "blur"]) b.addEventListener(e, stop);
  b.addEventListener("keydown", (e) => { if ((e.key === "Enter" || e.key === " ") && !e.repeat) { e.preventDefault(); start(e); } });
  b.addEventListener("keyup", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); stop(); } });
  b.addEventListener("contextmenu", (e) => e.preventDefault());
  return b;
}
/** For anyone who can't press and hold: two separate presses. */
export function twoStep(ask: string, yes: string, done: () => void): HTMLElement {
  const box = h("div");
  const first = h("button", { className: "quiet", type: "button", textContent: "Confirm without holding", on: { click: (e) => {
    if (!e.isTrusted) return;
    const go = h("button", { className: "go", type: "button", textContent: yes, on: { click: (x) => { if (x.isTrusted) { go.disabled = true; done(); } } } });
    box.replaceChildren(h("p", { className: "note", textContent: ask }), go);
    go.focus();
  } } });
  box.append(first);
  return box;
}
