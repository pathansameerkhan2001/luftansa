import type { NextRequest } from "next/server";
import { startOnlineCheckout } from "@/lib/orders/checkout";
import { clientIp } from "@/lib/orders/rate-limit";
import { errorResponse, getCheckoutDeps, json, readSameOriginJson, unavailable } from "@/lib/orders/server";

export const dynamic = "force-dynamic";

/**
 * POST /api/checkout/orders: validates the bag and delivery details, prices
 * them on the server, stores a PENDING order and creates its Razorpay order.
 * Idempotent per checkout key: retries return the same order (no duplicates).
 */
export async function POST(request: NextRequest) {
  try {
    const body = await readSameOriginJson(request);
    const deps = getCheckoutDeps();
    if (!deps) return unavailable();
    return json(await startOnlineCheckout(deps, body, clientIp(request.headers)));
  } catch (e) {
    return errorResponse(e, "create order");
  }
}
