"use server";
import { headers } from "next/headers";
import { sha256 } from "@/server/crypto";
import { logError, rateLimited } from "@/server/ops";
import { optOut } from "@/server/services/email";

export async function stopEmails(_before: { ok: boolean } | null, form: FormData): Promise<{ ok: boolean }> {
  try {
    const h = await headers();
    if (await rateLimited(`optout:${sha256(h.get("x-real-ip") ?? h.get("x-forwarded-for") ?? "unknown")}`, 600, 30)) return { ok: false };
    await optOut(String(form.get("token") ?? "").slice(0, 200));
    return { ok: true };
  } catch (e) {
    await logError("optout", e);
    return { ok: false };
  }
}
