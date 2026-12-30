import type { z } from "zod";
import type { Api } from "@/server/api";

export type RpcName = keyof Api;
export type RpcInput<K extends RpcName> = z.input<Api[K]["input"]>;
export type RpcOutput<K extends RpcName> = Awaited<ReturnType<Api[K]["run"]>>;

export class RpcError extends Error {
  constructor(readonly status: number, readonly code: string, message: string, readonly detail?: unknown) { super(message); this.name = "RpcError"; }
}
/** Reads our own reply format, whichever route it came from. */
export async function readReply<T>(res: Response): Promise<T> {
  const body = (await res.json().catch(() => null)) as { data?: T; error?: { code: string; message: string; detail?: unknown } } | null;
  if (res.ok && body && "data" in body) return body.data as T;
  // A full load on purpose: it clears whatever the signed-out page was still holding.
  // eslint-disable-next-line @next/next/no-location-assign-relative-destination
  if (res.status === 401 && typeof location !== "undefined") location.assign(`/sign-in?next=${encodeURIComponent(location.pathname + location.search)}`);
  throw new RpcError(res.status, body?.error?.code ?? "network", body?.error?.message ?? "The server didn't answer properly. Try again.", body?.error?.detail);
}
export async function rpc<K extends RpcName>(name: K, input: RpcInput<K>): Promise<RpcOutput<K>> {
  let res: Response;
  try {
    res = await fetch(`/api/rpc/${name}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(input) });
  } catch { throw new RpcError(0, "offline", "Couldn't reach the server. Check your connection, then try again."); }
  return readReply<RpcOutput<K>>(res);
}
export async function upload(kind: string, file: File): Promise<{ id: string }> {
  const body = new FormData();
  body.set("kind", kind); body.set("file", file);
  let res: Response;
  try { res = await fetch("/api/documents", { method: "POST", body }); } catch { throw new RpcError(0, "offline", "Couldn't reach the server. Check your connection, then try again."); }
  return readReply(res);
}
/** Saves a file the server makes. It's fetched first, so a problem shows as a message instead of replacing the page. */
export async function download(path: string): Promise<{ name: string }> {
  let res: Response;
  try { res = await fetch(path); } catch { throw new RpcError(0, "offline", "Couldn't reach the server. Check your connection, then try again."); }
  if (!res.ok) await readReply(res);
  const said = res.headers.get("content-disposition") ?? "", full = /filename\*=UTF-8''([^;]+)/i.exec(said)?.[1], name = full ? decodeURIComponent(full) : (/filename="([^"]+)"/.exec(said)?.[1] ?? "download");
  const url = URL.createObjectURL(await res.blob()), a = document.createElement("a");
  a.href = url; a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 30_000);
  return { name };
}
