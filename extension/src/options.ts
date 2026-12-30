import { ask, type Lookup } from "./messages";

declare const __APP__: string;
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const state = $("state"), form = $<HTMLFormElement>("connect"), token = $<HTMLInputElement>("token"), off = $<HTMLButtonElement>("off");
$<HTMLAnchorElement>("app").href = `${__APP__}/submit`;

function connected(l: Lookup) {
  form.hidden = true; off.hidden = false; $("list").hidden = false;
  state.textContent = l.waiting.length ? "Connected. Open one of these to fill in its form." : "Connected. When you approve an application and choose the extension, it shows up here.";
  $("list").hidden = !l.waiting.length;
  $("waiting").replaceChildren(...l.waiting.map((w) => {
    const li = document.createElement("li"), a = document.createElement("a");
    a.textContent = `${w.title}, ${w.company}`; a.target = "_blank"; a.rel = "noreferrer";
    if (/^https:\/\//.test(w.url)) a.href = w.url;
    li.append(a);
    return li;
  }));
}
function ready(message: string) { form.hidden = false; off.hidden = true; $("list").hidden = true; state.textContent = message; token.focus(); }

form.addEventListener("submit", async (e) => {
  e.preventDefault();
  state.textContent = "Connecting.";
  try { connected(await ask<"connect">({ do: "connect", token: token.value.trim() })); token.value = ""; } catch (x) { ready((x as Error).message); }
});
off.addEventListener("click", async () => { await ask<"disconnect">({ do: "disconnect" }); ready("Disconnected."); });
ask<"lookup">({ do: "lookup" }).then(connected, (e: Error & { code?: string }) => ready(e.code === "not_paired" ? "Not connected yet." : e.message));
