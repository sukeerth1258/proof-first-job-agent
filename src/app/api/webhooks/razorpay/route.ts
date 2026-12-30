import { randomUUID } from "node:crypto";
import { failure } from "@/server/http";
import { razorpayWebhook } from "@/server/services/billing";

export async function POST(req: Request) {
  try {
    const raw = await req.text();
    if (raw.length > 500_000) return new Response(null, { status: 413 });
    await razorpayWebhook(raw, req.headers.get("x-razorpay-signature"), req.headers.get("x-razorpay-event-id"));
    return Response.json({ ok: true });
  } catch (e) {
    // Anything but a 2xx makes Razorpay try again later.
    return failure(e, "webhook:razorpay", { requestId: randomUUID() });
  }
}
