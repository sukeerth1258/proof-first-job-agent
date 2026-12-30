import { safeEqual } from "@/server/crypto";
import { env } from "@/server/env";
import { scheduleRecurring } from "@/server/handlers";
import { logError } from "@/server/ops";
import { drain } from "@/server/queue";

export const maxDuration = 300;

/** Called by the schedule in vercel.json, or any scheduler that can send a header. Safe to call at any time. */
export async function GET(req: Request) {
  if (!safeEqual(req.headers.get("authorization") ?? "", `Bearer ${env().CRON_SECRET}`)) return new Response("Unauthorized", { status: 401 });
  try {
    await scheduleRecurring();
    return Response.json({ ran: await drain({ budgetMs: 270_000 }) });
  } catch (e) {
    await logError("cron", e);
    return Response.json({ error: "failed" }, { status: 500 });
  }
}
