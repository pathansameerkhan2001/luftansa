/**
 * Test fixture: a WhatsApp order as stored before ordering moved fully online.
 * The storefront can no longer create these (there is no WhatsApp checkout),
 * but such records still exist in the orders table and the admin must keep
 * handling them (status, offline payment, stock, dashboard). This writes one
 * through the orders service exactly as the removed WhatsApp checkout did.
 */
import type { CheckoutDeps } from "../../src/lib/orders/checkout";
import { priceCart } from "../../src/lib/orders/pricing";
import { checkoutRequestSchema } from "../../src/lib/orders/schemas";

/** The trailing client IP the removed checkout took is accepted and ignored, so callers read as before. */
export async function createLegacyWhatsAppOrder(deps: Pick<CheckoutDeps, "orders" | "loadProduct">, body: unknown, ...ignoredIp: [string?]): Promise<{ orderId: string }> {
  void ignoredIp;
  const input = checkoutRequestSchema.parse(body);
  const cart = await priceCart(input.items, deps.loadProduct);
  if (cart.issues.length > 0 || cart.lines.length === 0) throw new Error("legacy WhatsApp fixture: cart has issues");
  const { order } = await deps.orders.createOrReuse({ idempotencyKey: input.idempotencyKey, channel: "whatsapp", customer: input.customer, cart });
  return { orderId: order.id };
}
