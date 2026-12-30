import "server-only";
import { randomUUID } from "node:crypto";
import { unstable_rethrow } from "next/navigation";
import { z } from "zod";
import { viewer, type Viewer } from "./auth";
import { env } from "./env";
import { AppError, ProviderError } from "./errors";
import { logError, rateLimited } from "./ops";

const HEADERS = { "cache-control": "no-store" };
export const ok = (data: unknown, init?: ResponseInit) => Response.json({ data }, { ...init, headers: { ...HEADERS, ...init?.headers } });

export async function failure(e: unknown, scope: string, o: { requestId: string; userId?: string }): Promise<Response> {
  const send = (status: number, code: string, message: string, detail?: unknown) =>
    Response.json({ error: { code, message, detail, requestId: o.requestId } }, { status, headers: HEADERS });
  if (e instanceof AppError) return send(e.status, e.code, e.message, e.detail);
  if (e instanceof ProviderError) {
    await logError(scope, e, o);
    return send(e.status === 451 ? 451 : 502, e.status === 451 ? "opted_out" : "provider_error", e.message);
  }
  if (e instanceof z.ZodError) return send(400, "invalid_request", z.prettifyError(e).split("\n")[0]!.replace(/^✖ /, ""), z.flattenError(e).fieldErrors);
  const pg = (e as { code?: string })?.code;
  if (pg === "23505") return send(409, "already_exists", "That already exists.");
  if (pg === "23514" || pg === "22P02") return send(400, "invalid_request", "One of those values isn't allowed.");
  if (pg === "23503") return send(404, "not_found", "Something this refers to no longer exists.");
  // Details go to the log. The person gets a reference they can quote.
  await logError(scope, e, o);
  return send(500, "internal", `Something went wrong on our side. Quote reference ${o.requestId.slice(0, 8)} if you contact support.`);
}

/** Cookies travel with cross-site requests in some cases, so state changes must come from our own origin. */
export function assertSameOrigin(req: Request) {
  const origin = req.headers.get("origin");
  const site = req.headers.get("sec-fetch-site");
  if (origin ? origin !== new URL(env().APP_URL).origin : site !== "same-origin")
    throw new AppError(403, "bad_origin", "This request didn't come from the app.");
}

export const clientIp = (req: Request) =>
  req.headers.get("x-real-ip") ?? req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";

/** Wraps a signed-in route that isn't an RPC call: uploads, downloads and redirects. */
export function route<P = unknown>(
  scope: string,
  run: (req: Request, ctx: { viewer: Viewer; params: P }) => Promise<Response>,
  o: { limit?: [max: number, seconds: number]; admin?: boolean } = {},
) {
  return async (req: Request, ctx: { params: Promise<P> }): Promise<Response> => {
    const requestId = randomUUID();
    let userId: string | undefined;
    try {
      if (req.method !== "GET") assertSameOrigin(req);
      const v = await viewer();
      if (!v) throw new AppError(401, "signed_out", "Your session has ended. Sign in again to continue.");
      userId = v.userId;
      if (v.status !== "active") throw new AppError(403, "account_suspended", "This account is suspended.");
      if (o.admin && v.role !== "admin") throw new AppError(404, "not_found", "Not found.");
      const [max, seconds] = o.limit ?? [60, 60];
      if (await rateLimited(`${scope}:${userId}`, seconds, max)) throw new AppError(429, "slow_down", "That's a lot of requests. Wait a moment and try again.");
      return await run(req, { viewer: v, params: await ctx.params });
    } catch (e) {
      unstable_rethrow(e);
      return failure(e, scope, { requestId, userId });
    }
  };
}
