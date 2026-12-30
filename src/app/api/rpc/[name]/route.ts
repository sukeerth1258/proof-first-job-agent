import { api, type Api } from "@/server/api";
import { AppError } from "@/server/errors";
import { ok, route } from "@/server/http";
import { kick } from "@/server/kick";
import type { Endpoint } from "@/server/rpc";

export const maxDuration = 300;
const MAX_BODY = 1_000_000;

async function body(req: Request): Promise<unknown> {
  if (Number(req.headers.get("content-length") ?? 0) > MAX_BODY) throw new AppError(413, "too_large", "That's too much to send at once.");
  const text = await req.text();
  if (text.length > MAX_BODY) throw new AppError(413, "too_large", "That's too much to send at once.");
  try { return text ? JSON.parse(text) : {}; } catch { throw new AppError(400, "invalid_request", "That request wasn't readable."); }
}

export async function POST(req: Request, ctx: { params: Promise<{ name: string }> }) {
  const { name } = await ctx.params;
  const e = Object.hasOwn(api, name) ? (api[name as keyof Api] as unknown as Endpoint) : null;
  if (!e) return Response.json({ error: { code: "not_found", message: "Not found." } }, { status: 404 });
  return route<{ name: string }>(`rpc:${name}`, async (r, { viewer }) => {
    const out = await e.run(e.input.parse(await body(r)), viewer);
    if (e.work) kick(e.work);
    return ok(out ?? null);
  }, { limit: e.limit ?? [120, 60], admin: e.admin })(req, ctx);
}
