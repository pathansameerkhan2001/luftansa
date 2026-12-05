import "server-only";

import { NextResponse, type NextRequest } from "next/server";
import { getDataServices } from "@/lib/db/client";
import { getProductWithVariants } from "@/lib/db/products-service";
import { createRazorpayApi, gatewayFailure } from "@/lib/payments/razorpay-client";
import { logRazorpayConfigOnce, readRazorpayConfig } from "@/lib/payments/razorpay-config";
import { revalidateStorefront } from "@/lib/storefront/revalidate";
import { CheckoutError, type CheckoutDeps } from "./checkout";
import { OrdersService } from "./orders-service";

/** Real dependencies for the checkout routes, or null when the database is unavailable. */
export function getCheckoutDeps(): CheckoutDeps | null {
  const services = getDataServices();
  if (!services) return null;
  const { repo } = services;
  const rz = readRazorpayConfig();
  // Once per server instance: mode, key ID hint and which secrets are set (never their values).
  logRazorpayConfigOnce(rz);
  return {
    repo,
    // Stock changed: refresh cached product pages (the "[slug]" pattern covers every product page).
    orders: new OrdersService(repo, { onStockChanged: (ids) => revalidateStorefront(ids[0]) }),
    loadProduct: (id) => getProductWithVariants(repo, id),
    razorpay: rz.ok ? { config: rz.config, api: createRazorpayApi(rz.config) } : null,
  };
}

/** Read-only order access for server components (admin, confirmation page). */
export function getOrdersService(): OrdersService | null {
  const services = getDataServices();
  return services ? new OrdersService(services.repo) : null;
}

const NO_STORE = { "Cache-Control": "no-store", "X-Robots-Tag": "noindex, nofollow" };

export function json(data: unknown, status = 200): NextResponse {
  return NextResponse.json(data, { status, headers: NO_STORE });
}

const MAX_BODY_BYTES = 32 * 1024;

/**
 * Same-origin JSON POST body (checkout routes are called only by this site's
 * pages). Throws CheckoutError for a cross-site request or a bad body.
 */
export async function readSameOriginJson(request: NextRequest): Promise<unknown> {
  const origin = request.headers.get("origin");
  const sameOrigin = origin ? origin === request.nextUrl.origin : request.headers.get("sec-fetch-site") === "same-origin";
  if (!sameOrigin) throw new CheckoutError(403, "forbidden", "Request not allowed.");
  const text = await request.text();
  if (text.length > MAX_BODY_BYTES) throw new CheckoutError(413, "too_large", "Request too large.");
  try {
    return JSON.parse(text);
  } catch {
    throw new CheckoutError(400, "invalid_json", "Invalid request.");
  }
}

/** Maps an error to a safe JSON response; unexpected errors are logged without request data. */
export function errorResponse(e: unknown, context: string): NextResponse {
  if (e instanceof CheckoutError) {
    return json({ error: e.code, message: e.message, ...(e.details ?? {}) }, e.status);
  }
  // Razorpay API failures (e.g. rejected credentials): named in the log, 502 for the shopper.
  const gateway = gatewayFailure(e);
  if (gateway) {
    console.error(`${gateway.log} (during ${context})`);
    return json({ error: gateway.code, message: gateway.message }, gateway.status);
  }
  console.error(`[checkout] ${context} failed:`, e instanceof Error ? `${e.name}: ${e.message}` : "unknown error");
  return json({ error: "server_error", message: "Something went wrong. Please try again in a moment." }, 500);
}

export const unavailable = () =>
  json({ error: "ordering_unavailable", message: "Online ordering is temporarily unavailable. Please order on WhatsApp or try again later." }, 503);
