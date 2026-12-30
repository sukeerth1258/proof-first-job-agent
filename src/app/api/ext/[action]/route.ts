import { randomUUID } from "node:crypto";
import { z } from "zod";
import { env } from "@/server/env";
import { AppError } from "@/server/errors";
import { failure, ok } from "@/server/http";
import { rateLimited } from "@/server/ops";
import { asDownload } from "@/server/render/files";
import { extensionEvent, extensionFile, extensionLookup, extensionUser } from "@/server/services/submission";

const page = z.string().max(3000);
const actions = {
  lookup: async (u: string, b: unknown) => ok(await extensionLookup(u, z.object({ url: page }).parse(b).url)),
  file: async (u: string, b: unknown) => { const i = z.object({ submissionId: z.uuid(), kind: z.enum(["resume", "cover_letter"]) }).parse(b); return asDownload(await extensionFile(u, i.submissionId, i.kind)); },
  event: async (u: string, b: unknown) => {
    const { submissionId, ...e } = z.object({ submissionId: z.uuid(), type: z.enum(["form_opened", "form_filled", "submit_pressed", "confirmed", "failed"]), url: page, detail: z.string().max(1000).optional(), filled: z.array(z.object({ label: z.string().max(300), status: z.enum(["filled", "left", "failed"]) })).max(200).optional() }).parse(b);
    await extensionEvent(u, submissionId, e);
    return ok(null);
  },
};

/** The token is what authorises a call. Only our own extension may read replies from a browser. */
const cors = (req: Request): Record<string, string> => {
  const origin = req.headers.get("origin") ?? "", id = env().EXTENSION_ID;
  return id && origin === `chrome-extension://${id}` ? { "access-control-allow-origin": origin, "access-control-allow-headers": "authorization, content-type", "access-control-allow-methods": "POST", "access-control-max-age": "600", vary: "origin" } : { vary: "origin" };
};
export const OPTIONS = (req: Request) => new Response(null, { status: 204, headers: cors(req) });
export async function POST(req: Request, ctx: { params: Promise<{ action: string }> }) {
  const requestId = randomUUID();
  let userId: string | undefined, res: Response;
  try {
    const { action } = await ctx.params;
    if (!Object.hasOwn(actions, action)) throw new AppError(404, "not_found", "Not found.");
    // Web pages always send their origin. Nothing but an extension has business here.
    const origin = req.headers.get("origin");
    if (origin && !origin.startsWith("chrome-extension://")) throw new AppError(403, "bad_origin", "This request didn't come from the extension.");
    userId = await extensionUser(req.headers.get("authorization"));
    if (await rateLimited(`ext:${userId}`, 60, 120)) throw new AppError(429, "slow_down", "That's a lot of requests. Wait a moment and try again.");
    const text = await req.text();
    if (text.length > 100_000) throw new AppError(413, "too_large", "That's too much to send at once.");
    res = await actions[action as keyof typeof actions](userId, JSON.parse(text || "{}"));
  } catch (e) {
    res = e instanceof SyntaxError ? Response.json({ error: { code: "invalid_request", message: "That request wasn't readable." } }, { status: 400 }) : await failure(e, "ext", { requestId, userId });
  }
  for (const [k, v] of Object.entries(cors(req))) res.headers.set(k, v);
  return res;
}
