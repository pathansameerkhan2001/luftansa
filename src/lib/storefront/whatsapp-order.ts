/**
 * WhatsApp ordering (pure, no I/O).
 *
 * There is no online cart or checkout yet. Orders are placed by sending a
 * prefilled WhatsApp message to the confirmed store number (src/data/store.ts).
 * The message carries everything needed to fulfil the order: product, selected
 * size and its variant ID, quantity, unit price and total. It makes no promise
 * about delivery, payment or availability; the store confirms those.
 */
import { formatInr } from "@/data/products";
import { whatsappHref } from "@/data/store";

export interface WhatsAppOrderInput {
  productName: string;
  /** Product ID (slug). */
  productId: string;
  /** Variant ID, exactly as stored (e.g. "50ml", "00050"). */
  variantId: string;
  /** Variant label, e.g. "50 ml". */
  variantLabel: string;
  /** Selling price of one unit of the selected variant (INR). */
  unitPriceInr: number;
  quantity: number;
}

export function buildWhatsAppOrderMessage(order: WhatsAppOrderInput): string {
  const quantity = Math.max(1, Math.floor(order.quantity));
  const total = order.unitPriceInr * quantity;
  return [
    "Hello Luftansa, I would like to place an order:",
    "",
    `Product: ${order.productName}`,
    `Size: ${order.variantLabel}`,
    `Quantity: ${quantity}`,
    `Price: ${formatInr(order.unitPriceInr)} each`,
    `Total: ${formatInr(total)}`,
    `Product code: ${order.productId} / ${order.variantId}`,
    "",
    "Please confirm availability, payment and delivery details.",
  ].join("\n");
}

/** wa.me link with the prepared order message. */
export function whatsAppOrderHref(order: WhatsAppOrderInput): string {
  return whatsappHref(buildWhatsAppOrderMessage(order));
}

/* -------------------------------------------------------------------------- */
/* Checkout: whole bag + delivery details ("Order on WhatsApp" at checkout)   */
/* -------------------------------------------------------------------------- */

export interface WhatsAppCartLine {
  productName: string;
  productId: string;
  variantId: string;
  sizeLabel: string;
  unitPriceInr: number;
  quantity: number;
}

export interface WhatsAppCartOrder {
  /** Saved enquiry reference (absent only when it could not be saved). */
  reference?: string;
  lines: readonly WhatsAppCartLine[];
  subtotalInr: number;
  deliveryInr: number;
  totalInr: number;
  customer: {
    name: string;
    phone: string;
    email: string;
    addressLine1: string;
    addressLine2?: string;
    city: string;
    state: string;
    pincode: string;
  };
}

/** Prefilled message for a whole bag. Clearly not a payment: the store confirms the order. */
export function buildWhatsAppCartMessage(order: WhatsAppCartOrder): string {
  const c = order.customer;
  const items = order.lines.map((l, i) => {
    const qty = Math.max(1, Math.floor(l.quantity));
    return `${i + 1}. ${l.productName} – ${l.sizeLabel} × ${qty} = ${formatInr(l.unitPriceInr * qty)} (${l.productId} / ${l.variantId})`;
  });
  return [
    "Hello Luftansa, I would like to place an order:",
    ...(order.reference ? [`Order reference: ${order.reference}`] : []),
    "",
    ...items,
    "",
    `Subtotal: ${formatInr(order.subtotalInr)}`,
    `Delivery: ${order.deliveryInr === 0 ? "Free" : formatInr(order.deliveryInr)}`,
    `Total: ${formatInr(order.totalInr)}`,
    "",
    "Deliver to:",
    c.name,
    `Mobile: ${c.phone}`,
    `Email: ${c.email}`,
    c.addressLine1,
    ...(c.addressLine2 ? [c.addressLine2] : []),
    `${c.city}, ${c.state} – ${c.pincode}`,
    "",
    "Please confirm availability and payment. (Not paid online.)",
  ].join("\n");
}
