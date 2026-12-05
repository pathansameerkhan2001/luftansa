import type { NextRequest } from "next/server";
import { recordCheckoutEvent } from "@/lib/orders/checkout";
import { errorResponse, getCheckoutDeps, json, readSameOriginJson, unavailable } from "@/lib/orders/server";

export const dynamic = "force-dynamic";

/** POST /api/checkout/payment-event: the shopper closed the payment window, or a payment attempt failed. Never marks an order paid. */
export async function POST(request: NextRequest) {
  try {
    const body = await readSameOriginJson(request);
    const deps = getCheckoutDeps();
    if (!deps) return unavailable();
    return json(await recordCheckoutEvent(deps, body));
  } catch (e) {
    return errorResponse(e, "payment event");
  }
}
