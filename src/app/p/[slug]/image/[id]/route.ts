import { randomUUID } from "node:crypto";
import { z } from "zod";
import { failure } from "@/server/http";
import { fetchStored } from "@/server/services/documents";
import { publicImage } from "@/server/services/studio";

/** Serves a picture only while it's part of a published page. */
export async function GET(_req: Request, ctx: { params: Promise<{ slug: string; id: string }> }) {
  try {
    const { slug, id } = await ctx.params;
    const d = await publicImage(slug, z.uuid().parse(id));
    return new Response((await fetchStored(d.storage_path)) as Uint8Array<ArrayBuffer>, { headers: { "content-type": d.mime, "x-content-type-options": "nosniff", "content-security-policy": "sandbox; default-src 'none'", "cache-control": "public, max-age=300" } });
  } catch (e) {
    return failure(e, "portfolio:image", { requestId: randomUUID() });
  }
}
