import type { NextRequest } from "next/server";
import { createWhatsAppEnquiry } from "@/lib/orders/checkout";
import { clientIp } from "@/lib/orders/rate-limit";
import { errorResponse, getCheckoutDeps, json, readSameOriginJson, unavailable } from "@/lib/orders/server";

export const dynamic = "force-dynamic";

/**
 * POST /api/checkout/whatsapp: saves a WhatsApp enquiry (status
 * WHATSAPP_ENQUIRY, payment PENDING, never paid online; an admin confirms it) and
 * returns the prefilled WhatsApp message for the store number. Rate limited per IP.
 */
export async function POST(request: NextRequest) {
  try {
    const body = await readSameOriginJson(request);
    const deps = getCheckoutDeps();
    if (!deps) return unavailable();
    return json(await createWhatsAppEnquiry(deps, body, clientIp(request.headers)));
  } catch (e) {
    return errorResponse(e, "whatsapp enquiry");
  }
}
