import type { NextRequest } from "next/server";
import { handleRazorpayWebhook } from "@/lib/orders/checkout";
import { errorResponse, getCheckoutDeps, json } from "@/lib/orders/server";

export const dynamic = "force-dynamic";

const MAX_WEBHOOK_BYTES = 256 * 1024;

/**
 * POST /api/webhooks/razorpay: Razorpay server-to-server events
 * (payment.captured, order.paid, payment.failed; payment.authorized optional).
 * The signature is checked against the raw body exactly as received.
 * Duplicate deliveries are recognised by event ID. Errors return 5xx so
 * Razorpay retries; an invalid signature returns 400.
 */
export async function POST(request: NextRequest) {
  try {
    const rawBody = await request.text();
    if (rawBody.length > MAX_WEBHOOK_BYTES) return json({ error: "too_large" }, 413);
    const deps = getCheckoutDeps();
    if (!deps) return json({ error: "unavailable" }, 503);
    const result = await handleRazorpayWebhook(
      deps,
      rawBody,
      request.headers.get("x-razorpay-signature"),
      request.headers.get("x-razorpay-event-id"),
    );
    return json(result);
  } catch (e) {
    return errorResponse(e, "razorpay webhook");
  }
}
