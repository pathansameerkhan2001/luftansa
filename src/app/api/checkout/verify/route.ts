import type { NextRequest } from "next/server";
import { verifyCheckoutPayment } from "@/lib/orders/checkout";
import { errorResponse, getCheckoutDeps, json, readSameOriginJson, unavailable } from "@/lib/orders/server";

export const dynamic = "force-dynamic";

/**
 * POST /api/checkout/verify: checks the Razorpay signature against the stored
 * Razorpay order ID, then confirms with Razorpay that the payment is captured
 * before the order is marked paid.
 */
export async function POST(request: NextRequest) {
  try {
    const body = await readSameOriginJson(request);
    const deps = getCheckoutDeps();
    if (!deps) return unavailable();
    return json(await verifyCheckoutPayment(deps, body));
  } catch (e) {
    return errorResponse(e, "verify payment");
  }
}
