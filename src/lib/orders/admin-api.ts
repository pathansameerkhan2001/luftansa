import "server-only";

import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { adminErrorResponse, databaseUnavailable } from "@/lib/admin/api-errors";
import { getDataServices } from "@/lib/db/client";
import { revalidateStorefront } from "@/lib/storefront/revalidate";
import { OrderNotFoundError, OrderRuleError, OrdersService } from "./orders-service";
import { ReturnsService } from "./returns-service";
import { orderIdSchema, returnRequestIdSchema } from "./schemas";

/**
 * Shared plumbing for /api/admin/orders/* and /api/admin/settings/returns.
 * Authorization (admin session + same-origin writes) is done by withAdmin in
 * each route; every business rule is checked again in the services.
 */

/** Order and returns services for admin routes and pages (stock changes refresh the storefront). */
export function getAdminOrderServices(): { orders: OrdersService; returns: ReturnsService } | null {
  const services = getDataServices();
  if (!services) return null;
  const orders = new OrdersService(services.repo, { onStockChanged: (ids) => ids.forEach((id) => revalidateStorefront(id)) });
  return { orders, returns: new ReturnsService(services.repo, orders) };
}

/**
 * Kill switch: ORDER_ADMIN_ACTIONS=off makes every admin order change return
 * 503 (viewing still works). Checkout and webhooks are not affected.
 */
export function orderAdminActionsDisabled(env: Record<string, string | undefined> = process.env): boolean {
  return env.ORDER_ADMIN_ACTIONS?.trim().toLowerCase() === "off";
}

const NO_STORE = { "Cache-Control": "no-store", "X-Robots-Tag": "noindex, nofollow" };
export const adminJson = (data: unknown, status = 200) => NextResponse.json(data, { status, headers: NO_STORE });

const MAX_BODY_BYTES = 16 * 1024;

/** Reads and validates a JSON body; a bad body is a 400 with field messages. */
export async function readAdminBody<S extends z.ZodType>(request: NextRequest, schema: S): Promise<z.infer<S>> {
  const text = await request.text();
  if (text.length > MAX_BODY_BYTES) throw new OrderRuleError(400, "too_large", "Request too large.");
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new OrderRuleError(400, "invalid_json", "Invalid request.");
  }
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const i of parsed.error.issues) {
      const path = i.path.map(String).join(".");
      if (!(path in fieldErrors)) fieldErrors[path] = i.message;
    }
    throw new OrderRuleError(400, "invalid_request", "Please check the highlighted details.", { fieldErrors });
  }
  return parsed.data;
}

/** Validated order ID from the route; anything else is a 404 (never reaches the database). */
export function orderIdParam(value: string): string {
  if (!orderIdSchema.safeParse(value).success) throw new OrderNotFoundError();
  return value;
}
export function returnIdParam(value: string): string {
  if (!returnRequestIdSchema.safeParse(value).success) throw new OrderRuleError(404, "request_not_found", "This request was not found.");
  return value;
}

/** Runs an admin order action: kill switch, database check, error mapping. */
export async function runOrderAction(context: string, action: (services: NonNullable<ReturnType<typeof getAdminOrderServices>>) => Promise<unknown>): Promise<NextResponse> {
  if (orderAdminActionsDisabled()) {
    return adminJson({ error: "order_actions_disabled", message: "Order changes are temporarily disabled. Viewing still works." }, 503);
  }
  try {
    const services = getAdminOrderServices();
    if (!services) return databaseUnavailable();
    return adminJson({ ok: true, ...((await action(services)) as object) });
  } catch (e) {
    return orderActionError(e, context);
  }
}

export function orderActionError(e: unknown, context: string): NextResponse {
  if (e instanceof OrderRuleError) return adminJson({ error: e.code, message: e.message, ...(e.details ?? {}) }, e.status);
  if (e instanceof OrderNotFoundError) return adminJson({ error: "order_not_found", message: "This order was not found." }, 404);
  return adminErrorResponse(e, context);
}

/** Request field schemas shared by the routes. */
export const expectedVersionSchema = z.number().int().min(1);
export const noteSchema = z.string().max(300).optional();
/** Rupees with at most 2 decimals → paise. */
export const rupeesToPaiseSchema = z
  .number()
  .positive("Enter an amount")
  .max(10_000_000)
  .refine((v) => Number.isInteger(Math.round(v * 100)) && Math.abs(v * 100 - Math.round(v * 100)) < 1e-6, "At most 2 decimals")
  .transform((v) => Math.round(v * 100));
