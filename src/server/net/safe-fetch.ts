import "server-only";
import { lookup as dnsLookup } from "node:dns";
import http from "node:http";
import https from "node:https";
import { BlockList, isIP } from "node:net";
import { createBrotliDecompress, createGunzip, createInflate } from "node:zlib";

/**
 * Fetches a public web page chosen by outside data. Refuses private networks
 * (checked on the address actually connected to, so DNS can't be swapped
 * underneath us), caps size, time and redirects, and sends no credentials.
 */
const blocked = new BlockList();
for (const [a, n] of [["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16], ["172.16.0.0", 12], ["192.0.0.0", 24],
  ["192.0.2.0", 24], ["192.88.99.0", 24], ["192.168.0.0", 16], ["198.18.0.0", 15], ["198.51.100.0", 24], ["203.0.113.0", 24], ["224.0.0.0", 4], ["240.0.0.0", 4]] as const)
  blocked.addSubnet(a, n, "ipv4");
for (const [a, n] of [["::", 128], ["::1", 128], ["64:ff9b::", 96], ["64:ff9b:1::", 48], ["100::", 64], ["2001::", 23], ["2001:db8::", 32], ["2002::", 16], ["fc00::", 7], ["fe80::", 10], ["ff00::", 8]] as const)
  blocked.addSubnet(a, n, "ipv6");

export function isPublicAddress(ip: string): boolean {
  const mapped = ip.toLowerCase().match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/)?.[1];
  if (mapped) return isPublicAddress(mapped);
  const v = isIP(ip);
  if (!v || (v === 6 && ip.toLowerCase().startsWith("::ffff:"))) return false;
  return !blocked.check(ip, v === 6 ? "ipv6" : "ipv4");
}

export class BlockedUrlError extends Error {}
export interface Page { url: string; status: number; contentType: string; text: string }
export const USER_AGENT = "ProofFirstBot/1.0 (company research; respects robots.txt)";

function once(url: URL, o: { maxBytes: number; timeoutMs: number; accept: string }): Promise<Page & { location?: string }> {
  return new Promise((resolve, reject) => {
    const guardedLookup = ((host: string, options: { all?: boolean }, cb: (e: Error | null, a?: unknown, f?: number) => void) =>
      dnsLookup(host, { ...options, all: true }, (e, addrs) => {
        if (e) return cb(e);
        const list = addrs as unknown as { address: string; family: number }[];
        if (!list.length || list.some((a) => !isPublicAddress(a.address))) return cb(new BlockedUrlError(`${host} is not a public address`));
        return options.all ? cb(null, list) : cb(null, list[0]!.address, list[0]!.family);
      })) as unknown as typeof dnsLookup;
    const req = (url.protocol === "https:" ? https : http).request(url, {
      method: "GET", lookup: guardedLookup as never, signal: AbortSignal.timeout(o.timeoutMs),
      headers: { "user-agent": USER_AGENT, accept: o.accept, "accept-encoding": "gzip, deflate, br", "accept-language": "en" },
    }, (res) => {
      const status = res.statusCode ?? 0;
      if (status >= 300 && status < 400 && res.headers.location) {
        res.resume();
        return resolve({ url: url.toString(), status, contentType: "", text: "", location: res.headers.location });
      }
      const enc = res.headers["content-encoding"];
      const body = enc === "gzip" ? res.pipe(createGunzip()) : enc === "br" ? res.pipe(createBrotliDecompress()) : enc === "deflate" ? res.pipe(createInflate()) : res;
      const chunks: Buffer[] = [];
      let size = 0;
      const finish = () => resolve({ url: url.toString(), status, contentType: String(res.headers["content-type"] ?? ""), text: Buffer.concat(chunks).toString("utf8") });
      body.on("data", (c: Buffer) => {
        size += c.length;
        chunks.push(c);
        // Enough to read a page; the rest is dropped rather than buffered.
        if (size > o.maxBytes) { finish(); req.destroy(); }
      });
      body.on("end", finish);
      body.on("error", reject);
      res.on("error", reject);
    });
    req.on("error", reject);
    req.end();
  });
}

export async function safeFetch(input: string, o: Partial<{ maxBytes: number; timeoutMs: number; accept: string }> = {}): Promise<Page> {
  let url = new URL(input);
  for (let hop = 0; hop <= 4; hop++) {
    if (url.protocol !== "https:" && url.protocol !== "http:") throw new BlockedUrlError("Only web addresses are allowed");
    if (url.username || url.password) throw new BlockedUrlError("Addresses with credentials are not allowed");
    if (url.port && !["80", "443"].includes(url.port)) throw new BlockedUrlError("Unusual ports are not allowed");
    const host = url.hostname.replace(/^\[|\]$/g, "");
    // Literal IPs skip DNS lookup, so check them here.
    if (isIP(host) ? !isPublicAddress(host) : !host.includes(".")) throw new BlockedUrlError(`${host} is not a public address`);
    const r = await once(url, { maxBytes: o.maxBytes ?? 2_000_000, timeoutMs: o.timeoutMs ?? 12_000, accept: o.accept ?? "text/html,application/xhtml+xml" });
    if (!r.location) return r;
    url = new URL(r.location, url);
  }
  throw new Error("Too many redirects");
}

/** Minimal robots.txt check for our user agent. An unreachable robots.txt (5xx) means "don't". */
export function robotsAllows(robots: string, path: string): boolean {
  const groups: { agents: string[]; rules: [allow: boolean, path: string][] }[] = [];
  let open = false;
  for (const raw of robots.split(/\r?\n/)) {
    const m = raw.replace(/#.*/, "").match(/^\s*([a-z-]+)\s*:\s*(.*?)\s*$/i);
    if (!m) continue;
    const k = m[1]!.toLowerCase(), v = m[2]!;
    if (k === "user-agent") {
      if (!open) groups.push({ agents: [], rules: [] });
      groups.at(-1)!.agents.push(v.toLowerCase());
      open = true;
    } else {
      open = false;
      if ((k === "allow" || k === "disallow") && v) groups.at(-1)?.rules.push([k === "allow", v]);
    }
  }
  const g = groups.filter((x) => x.agents.some((a) => a !== "*" && "prooffirstbot".includes(a)));
  const rules = (g.length ? g : groups.filter((x) => x.agents.includes("*"))).flatMap((x) => x.rules);
  const hits = rules.filter(([, p]) => new RegExp("^" + p.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*").replace(/\\\$$/, "$")).test(path));
  hits.sort((a, b) => b[1].length - a[1].length || Number(b[0]) - Number(a[0]));
  return hits[0]?.[0] ?? true;
}
