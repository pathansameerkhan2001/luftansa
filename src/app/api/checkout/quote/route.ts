import type { NextRequest } from "next/server";
import { quoteCart } from "@/lib/orders/checkout";
import { errorResponse, getCheckoutDeps, json, readSameOriginJson, unavailable } from "@/lib/orders/server";

export const dynamic = "force-dynamic";

/** POST /api/checkout/quote: server prices, stock and availability for the bag (no writes). */
export async function POST(request: NextRequest) {
  try {
    const body = await readSameOriginJson(request);
    const deps = getCheckoutDeps();
    if (!deps) return unavailable();
    return json(await quoteCart(deps, body));
  } catch (e) {
    return errorResponse(e, "quote");
  }
}
