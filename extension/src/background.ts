import type { Ask, Replies, Reply } from "./messages";

declare const __APP__: string;
/** Only the extension's own pages and this worker can read the token. Scripts running inside employer pages can't. */
const locked = chrome.storage.local.setAccessLevel({ accessLevel: "TRUSTED_CONTEXTS" });
class Problem extends Error { constructor(readonly code: string, message: string) { super(message); } }

async function call(action: string, body: unknown, token?: string): Promise<Response> {
  await locked;
  const t = token ?? ((await chrome.storage.local.get("token")) as { token?: string }).token;
  if (!t) throw new Problem("not_paired", "Connect the extension first. Settings has the code.");
  const r = await fetch(`${__APP__}/api/ext/${action}`, { method: "POST", headers: { authorization: `Bearer ${t}`, "content-type": "application/json" }, body: JSON.stringify(body) })
    .catch(() => { throw new Problem("offline", "Couldn't reach Proof First. Check your connection."); });
  if (r.ok) return r;
  const e = ((await r.json().catch(() => null)) as { error?: { code: string; message: string } } | null)?.error;
  throw new Problem(e?.code ?? "failed", e?.message ?? "Proof First didn't answer properly. Try again.");
}
const json = async <T>(r: Response) => ((await r.json()) as { data: T }).data;
const pendingKey = (tab?: number) => `pending:${tab}`;

const handlers: { [K in Ask["do"]]: (m: Extract<Ask, { do: K }>, s: chrome.runtime.MessageSender) => Promise<Replies[K]> } = {
  // The address comes from Chrome, not from the page's script.
  lookup: async (_, s) => json(await call("lookup", { url: s.tab?.url ?? "" })),
  file: async (m) => {
    const r = await call("file", { submissionId: m.submissionId, kind: m.kind }), bytes = new Uint8Array(await r.arrayBuffer());
    let bin = "";
    for (let i = 0; i < bytes.length; i += 32_768) bin += String.fromCharCode(...bytes.subarray(i, i + 32_768));
    return { name: r.headers.get("content-disposition")?.match(/filename="([^"]+)"/)?.[1] ?? `${m.kind}.pdf`, type: r.headers.get("content-type")?.split(";")[0] ?? "application/pdf", base64: btoa(bin) };
  },
  event: async (m, s) => {
    await call("event", { submissionId: m.submissionId, type: m.type, url: s.tab?.url ?? "", detail: m.detail, filled: m.filled });
    const key = pendingKey(s.tab?.id);
    if (m.type === "submit_pressed") await chrome.storage.session.set({ [key]: { submissionId: m.submissionId, title: m.title ?? "", company: m.company ?? "" } });
    if (m.type === "confirmed" || m.type === "failed") await chrome.storage.session.remove(key);
    return null;
  },
  pending: async (_, s) => { const key = pendingKey(s.tab?.id); return ((await chrome.storage.session.get(key)) as Record<string, Replies["pending"]>)[key] ?? null; },
  connect: async (m) => { const seen = await json<Replies["connect"]>(await call("lookup", { url: "" }, m.token)); await chrome.storage.local.set({ token: m.token }); return seen; },
  disconnect: async () => { await chrome.storage.local.remove("token"); return null; },
};

chrome.runtime.onMessage.addListener((m: Ask, sender, send: (r: Reply<unknown>) => void) => {
  if (sender.id !== chrome.runtime.id || !Object.hasOwn(handlers, m?.do)) return false;
  // Employer pages may only ask about their own form. Connecting is for the extension's own page.
  if (sender.tab && !sender.url?.startsWith(`chrome-extension://${chrome.runtime.id}/`) && (m.do === "connect" || m.do === "disconnect")) return false;
  (handlers[m.do] as (m: Ask, s: chrome.runtime.MessageSender) => Promise<unknown>)(m, sender)
    .then((data) => send({ ok: true, data }), (e: Error) => send({ ok: false, code: e instanceof Problem ? e.code : "failed", message: e instanceof Problem ? e.message : "Something went wrong in the extension." }));
  return true;
});
chrome.tabs.onRemoved.addListener((id) => void chrome.storage.session.remove(pendingKey(id)));
chrome.runtime.onInstalled.addListener((d) => { if (d.reason === "install") void chrome.runtime.openOptionsPage(); });
