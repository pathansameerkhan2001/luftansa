/**
 * Order lifecycle rules (pure, no I/O): which status changes an admin may
 * make, and the customer-facing progress timeline.
 *
 * Payment status is never changed here. It follows server-verified facts only:
 * Razorpay payments/refunds (online) or an admin-recorded offline payment
 * (WhatsApp). Moving an order through fulfilment can never mark it paid.
 */
import { isPaidLike, ORDER_STATUS_LABEL, type OrderItem, type OrderStatus } from "./schemas";

/** Status changes an admin may make, before order-specific checks (adminTransitionProblem). */
export const ADMIN_TRANSITIONS: Readonly<Record<OrderStatus, readonly OrderStatus[]>> = {
  WHATSAPP_ENQUIRY: ["CONFIRMED", "CANCELLED"],
  // Online orders become CONFIRMED only through a verified payment.
  PENDING_PAYMENT: ["CANCELLED"],
  PAYMENT_FAILED: ["CANCELLED"],
  CONFIRMED: ["PROCESSING", "CANCELLED"],
  PROCESSING: ["PACKED", "CANCELLED"],
  PACKED: ["SHIPPED", "CANCELLED"],
  SHIPPED: ["OUT_FOR_DELIVERY", "DELIVERED"],
  OUT_FOR_DELIVERY: ["DELIVERED"],
  DELIVERED: [],
  CANCELLED: [],
};

/** Fulfilment statuses after confirmation, in order. */
export const FULFILMENT_STATUSES: readonly OrderStatus[] = ["CONFIRMED", "PROCESSING", "PACKED", "SHIPPED", "OUT_FOR_DELIVERY", "DELIVERED"];

/** Confirmed but not handed to a courier: stock may still be restored on cancellation. */
export const UNSHIPPED_CONFIRMED: readonly OrderStatus[] = ["CONFIRMED", "PROCESSING", "PACKED"];

/** Statuses at which courier details may be entered or corrected. */
export const SHIPMENT_EDITABLE: readonly OrderStatus[] = ["PACKED", "SHIPPED", "OUT_FOR_DELIVERY", "DELIVERED"];

/**
 * Why an admin may not move `order` to `to`, or null when the change is allowed.
 * `withShipment`: courier details supplied with the change (required for SHIPPED).
 * Messages are written for the admin.
 */
export function adminTransitionProblem(order: OrderItem, to: OrderStatus, options: { withShipment?: boolean } = {}): string | null {
  const from = order.orderStatus;
  if (from === to) return `The order is already ${ORDER_STATUS_LABEL[to].toLowerCase()}.`;
  if (!ADMIN_TRANSITIONS[from].includes(to)) {
    return `An order that is ${ORDER_STATUS_LABEL[from].toLowerCase()} cannot be changed to ${ORDER_STATUS_LABEL[to].toLowerCase()}.`;
  }
  if (to === "CONFIRMED" && order.channel !== "whatsapp") return "Online orders are confirmed by their verified payment only.";
  if (order.channel === "online" && FULFILMENT_STATUSES.includes(to)) {
    if (order.paymentStatus === "REFUNDED") return "This order has been fully refunded. It can only be cancelled.";
    if (!isPaidLike(order.paymentStatus)) return "This online order has not been paid.";
  }
  if (to === "SHIPPED" && !order.shipment && !options.withShipment) return "Add the courier details before marking the order shipped.";
  return null;
}

/** Status changes the admin UI may offer for this order (SHIPPED: the form asks for courier details). */
export function allowedAdminTransitions(order: OrderItem): OrderStatus[] {
  return ADMIN_TRANSITIONS[order.orderStatus].filter((to) => adminTransitionProblem(order, to, { withShipment: true }) === null);
}

/* ------------------------------------------------------------------------ */
/* Customer timeline                                                        */
/* ------------------------------------------------------------------------ */

export const TIMELINE_STEPS = [
  { key: "PLACED", label: "Order Placed" },
  { key: "CONFIRMED", label: "Order Confirmed" },
  { key: "PROCESSING", label: "Processing" },
  { key: "PACKED", label: "Packed" },
  { key: "SHIPPED", label: "Shipped" },
  { key: "OUT_FOR_DELIVERY", label: "Out for Delivery" },
  { key: "DELIVERED", label: "Delivered" },
] as const;

export interface TimelineStep {
  key: (typeof TIMELINE_STEPS)[number]["key"];
  label: string;
  state: "done" | "current" | "upcoming";
  /** When the step was recorded; absent when it was skipped or not reached (never invented). */
  at?: string;
}

/**
 * Progress timeline from the stored status and status times. The latest step
 * reached is "current" (Delivered is "done"). Earlier steps are "done", with
 * their recorded time when there is one: a step an admin skipped (e.g.
 * Shipped straight to Delivered) has no time, and no time is ever invented.
 * A cancelled or failed order shows how far it got, plus `closed`.
 */
export function orderTimeline(order: OrderItem): { steps: TimelineStep[]; closed?: "CANCELLED" | "PAYMENT_FAILED" } {
  const status = order.orderStatus;
  let reached = 0; // 0 = Order Placed
  const fulfilment = FULFILMENT_STATUSES.indexOf(status);
  if (fulfilment >= 0) reached = fulfilment + 1;
  else if (status === "CANCELLED") {
    FULFILMENT_STATUSES.forEach((s, i) => {
      if (order.statusTimes[s]) reached = i + 1;
    });
  }
  const last = TIMELINE_STEPS.length - 1;
  const steps = TIMELINE_STEPS.map((s, i): TimelineStep => {
    const at = s.key === "PLACED" ? order.createdAt : order.statusTimes[s.key];
    const state = i < reached || (i === reached && i === last) ? "done" : i === reached ? "current" : "upcoming";
    return { key: s.key, label: s.label, state, ...(at && i <= reached ? { at } : {}) };
  });
  const closed = status === "CANCELLED" || status === "PAYMENT_FAILED" ? status : undefined;
  return { steps, ...(closed ? { closed } : {}) };
}
