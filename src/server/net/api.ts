import "server-only";
import { OptedOutError, ProviderError } from "../errors";

/** JSON request to a fixed, known provider host. */
export async function api<T>(provider: string, url: string | URL, init: RequestInit & { timeoutMs?: number; okStatus?: number[] } = {}): Promise<{ data: T; status: number; headers: Headers }> {
  const { timeoutMs = 20_000, okStatus = [], ...rest } = init;
  let res: Response;
  try {
    res = await fetch(url, { ...rest, cache: "no-store", signal: AbortSignal.timeout(timeoutMs) });
  } catch (e) {
    throw new ProviderError(provider, `${provider} didn't respond (${e instanceof Error ? e.name : "network error"}).`, true);
  }
  const text = await res.text();
  if (res.status === 451) throw new OptedOutError(provider);
  if (!res.ok && !okStatus.includes(res.status)) {
    const why = res.status === 401 || res.status === 403 ? "rejected our credentials or access level"
      : res.status === 429 ? "says we've hit its usage limit" : `returned an error (${res.status})`;
    throw new ProviderError(provider, `${provider} ${why}.`, res.status === 429 || res.status >= 500, res.status);
  }
  try {
    return { data: (text ? JSON.parse(text) : null) as T, status: res.status, headers: res.headers };
  } catch {
    throw new ProviderError(provider, `${provider} sent a reply we couldn't read.`, true, res.status);
  }
}
