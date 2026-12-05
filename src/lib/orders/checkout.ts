/**
 * Checkout flows behind the /api/checkout/* routes and the Razorpay webhook.
 * Every dependency is injected (database services, product loader, Razorpay
 * API), so the whole flow is unit-tested with fakes and no network.
 */
import type { Repository } from "../db/repository";
import { whatsappHref } from "@/data/store";
import { buildWhatsAppCartMessage } from "@/lib/storefront/whatsapp-order";
import type { RazorpayApi, RazorpayPayment } from "@/lib/payments/razorpay-client";
import type { RazorpayConfig } from "@/lib/payments/razorpay-config";
import { verifyPaymentSignature, verifyWebhookSignature } from "@/lib/payments/razorpay-signature";
import { IdempotencyMismatchError, OrdersService, sha256Hex, type RefundFacts } from "./orders-service";
import { priceCart, type CartIssue, type PricedCart, type ProductLoader } from "./pricing";
import { RATE_LIMITS, takeRateLimit } from "./rate-limit";
import {
  checkoutRequestSchema,
  isPaidLike,
  paymentEventRequestSchema,
  quoteRequestSchema,
  verifyRequestSchema,
  type OrderItem,
  type OrderStatus,
} from "./schemas";
import type { z } from "zod";

export interface CheckoutDeps {
  repo: Repository;
  orders: OrdersService;
  loadProduct: ProductLoader;
  /** Null when Razorpay is not configured: online payment is then unavailable (WhatsApp still works). */
  razorpay: { config: RazorpayConfig; api: RazorpayApi } | null;
}

export class CheckoutError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly details?: Record<string, unknown>,
  ) {
    super(message);
  }
}

/* ------------------------------------------------------------------------ */

function parse<S extends z.ZodType>(schema: S, body: unknown): z.infer<S> {
  const result = schema.safeParse(body);
  if (!result.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of result.error.issues) {
      const path = issue.path.join(".");
      if (!(path in fieldErrors)) fieldErrors[path] = issue.message;
    }
    throw new CheckoutError(400, "invalid_request", "Please check the highlighted details.", { fieldErrors });
  }
  return result.data;
}

export interface QuoteLine {
  productId: string;
  variantId: string;
  productName: string;
  fragrance: string;
  productType: string;
  sizeLabel: string;
  unitPriceInr: number;
  quantity: number;
  lineTotalInr: number;
}
export interface Quote {
  lines: QuoteLine[];
  issues: CartIssue[];
  subtotalInr: number;
  deliveryInr: number;
  totalInr: number;
}

function toQuote(cart: PricedCart): Quote {
  return {
    lines: cart.lines.map((l) => ({
      productId: l.productId,
      variantId: l.variantId,
      productName: l.productName,
      fragrance: l.fragrance,
      productType: l.productType,
      sizeLabel: l.sizeLabel,
      unitPriceInr: l.unitPricePaise / 100,
      quantity: l.quantity,
      lineTotalInr: l.lineTotalPaise / 100,
    })),
    issues: cart.issues,
    subtotalInr: cart.subtotalPaise / 100,
    deliveryInr: cart.deliveryPaise / 100,
    totalInr: cart.totalPaise / 100,
  };
}

async function pricedOrThrow(deps: CheckoutDeps, items: Parameters<typeof priceCart>[0]): Promise<PricedCart> {
  const cart = await priceCart(items, deps.loadProduct);
  if (cart.issues.length > 0 || cart.lines.length === 0) {
    throw new CheckoutError(409, "cart_changed", "Some items in your bag have changed. Please review your bag.", { quote: toQuote(cart) });
  }
  return cart;
}

async function limitOrThrow(deps: CheckoutDeps, rule: (typeof RATE_LIMITS)[keyof typeof RATE_LIMITS], ip: string) {
  if (!(await takeRateLimit(deps.repo, rule, ip))) {
    throw new CheckoutError(429, "rate_limited", "Too many attempts. Please wait a few minutes and try again.");
  }
}

function paymentsOrThrow(deps: CheckoutDeps) {
  if (!deps.razorpay) throw new CheckoutError(503, "payments_unavailable", "Online payment is not available right now. You can still order on WhatsApp.");
  return deps.razorpay;
}

/* ------------------------------------------------------------------------ */
/* Quote                                                                    */
/* ------------------------------------------------------------------------ */

export async function quoteCart(deps: Pick<CheckoutDeps, "loadProduct">, body: unknown): Promise<Quote> {
  const { items } = parse(quoteRequestSchema, body);
  return toQuote(await priceCart(items, deps.loadProduct));
}

/* ------------------------------------------------------------------------ */
/* Pay online: create order                                                 */
/* ------------------------------------------------------------------------ */

export type StartCheckoutResult =
  | { status: "paid"; orderId: string }
  | {
      status: "pending";
      orderId: string;
      razorpayOrderId: string;
      amountPaise: number;
      currency: "INR";
      keyId: string;
      prefill: { name: string; email: string; contact: string };
      quote: Quote;
    };

export async function startOnlineCheckout(deps: CheckoutDeps, body: unknown, ip: string): Promise<StartCheckoutResult> {
  const razorpay = paymentsOrThrow(deps);
  const input = parse(checkoutRequestSchema, body);
  await limitOrThrow(deps, RATE_LIMITS.checkout, ip);
  const cart = await pricedOrThrow(deps, input.items);

  let order: OrderItem;
  try {
    ({ order } = await deps.orders.createOrReuse({ idempotencyKey: input.idempotencyKey, channel: "online", customer: input.customer, cart }));
  } catch (e) {
    if (e instanceof IdempotencyMismatchError) throw new CheckoutError(409, "checkout_key_reused", "Your order details changed. Please try again.");
    throw e;
  }

  if (isPaidLike(order.paymentStatus)) return { status: "paid", orderId: order.id };
  if (order.orderStatus !== "PENDING_PAYMENT" && order.orderStatus !== "PAYMENT_FAILED") {
    throw new CheckoutError(409, "order_closed", "This order can no longer be paid. Please start a new checkout.");
  }

  if (!order.razorpayOrderId) {
    const rzpOrder = await razorpay.api.createOrder({
      amount: order.totalPaise,
      currency: order.currency,
      receipt: order.id,
      notes: { orderId: order.id },
    });
    if (rzpOrder.amount !== order.totalPaise || rzpOrder.currency !== order.currency) {
      throw new CheckoutError(502, "gateway_mismatch", "The payment gateway returned an unexpected amount. Nothing was charged.");
    }
    order = await deps.orders.attachRazorpayOrder(order.id, rzpOrder.id);
  }

  return {
    status: "pending",
    orderId: order.id,
    razorpayOrderId: order.razorpayOrderId!,
    amountPaise: order.totalPaise,
    currency: order.currency,
    keyId: razorpay.config.keyId,
    prefill: { name: order.customer.name, email: order.customer.email, contact: `+91${order.customer.phone}` },
    quote: toQuote({ lines: order.items, issues: [], subtotalPaise: order.subtotalPaise, deliveryPaise: order.deliveryPaise, totalPaise: order.totalPaise }),
  };
}

/* ------------------------------------------------------------------------ */
/* Pay online: verify the checkout response                                 */
/* ------------------------------------------------------------------------ */

export type VerifyResult = { status: "paid" | "pending" | "failed"; orderId: string };

/**
 * Captures an authorized payment for the stored amount. Never for an order
 * that is already paid (no second charge) or cancelled (nothing to charge
 * for): Razorpay releases uncaptured authorizations automatically.
 */
async function captureIfAuthorized(api: RazorpayApi, order: OrderItem, payment: RazorpayPayment): Promise<RazorpayPayment> {
  if (payment.status !== "authorized") return payment;
  if (isPaidLike(order.paymentStatus) || order.orderStatus === "CANCELLED") return payment;
  if (payment.amount !== order.totalPaise || payment.currency !== order.currency) return payment;
  try {
    return await api.capturePayment(payment.id, order.totalPaise, order.currency);
  } catch {
    // Already captured automatically (or temporarily unavailable): read the current state.
    return api.fetchPayment(payment.id);
  }
}

export async function verifyCheckoutPayment(deps: CheckoutDeps, body: unknown): Promise<VerifyResult> {
  const razorpay = paymentsOrThrow(deps);
  const input = parse(verifyRequestSchema, body);
  const order = await deps.orders.getForCustomer(input.orderId, input.idempotencyKey);
  if (!order) throw new CheckoutError(404, "order_not_found", "We could not find this order.");
  if (!order.razorpayOrderId || order.razorpayOrderId !== input.razorpay_order_id) {
    throw new CheckoutError(400, "order_mismatch", "This payment does not belong to this order.");
  }

  // Signature over OUR stored Razorpay order ID, never the browser's copy.
  const valid = verifyPaymentSignature({
    razorpayOrderId: order.razorpayOrderId,
    razorpayPaymentId: input.razorpay_payment_id,
    signature: input.razorpay_signature,
    keySecret: razorpay.config.keySecret,
  });
  if (!valid) {
    await deps.orders.addEvent(order.id, { at: new Date().toISOString(), source: "verify", type: "signature_invalid", detail: input.razorpay_payment_id });
    throw new CheckoutError(400, "invalid_signature", "We could not verify this payment.");
  }

  if (isPaidLike(order.paymentStatus)) return { status: "paid", orderId: order.id };

  // The signature proves Razorpay issued this payment for this order; the
  // payment's live status decides whether it is paid.
  let payment = await razorpay.api.fetchPayment(input.razorpay_payment_id);
  if (payment.order_id !== order.razorpayOrderId) throw new CheckoutError(400, "order_mismatch", "This payment does not belong to this order.");
  payment = await captureIfAuthorized(razorpay.api, order, payment);

  if (payment.status === "captured") {
    const result = await deps.orders.markPaid(order.id, payment, "verify");
    if (result.outcome === "rejected") throw new CheckoutError(409, "payment_mismatch", "This payment could not be matched to your order. Our team will contact you.");
    return { status: "paid", orderId: order.id };
  }
  if (payment.status === "failed") {
    await deps.orders.markFailed(order.id, { paymentId: payment.id, code: payment.error_code ?? undefined, description: payment.error_description ?? undefined, reason: payment.error_reason ?? undefined }, "verify");
    return { status: "failed", orderId: order.id };
  }
  return { status: "pending", orderId: order.id };
}

/* ------------------------------------------------------------------------ */
/* Pay online: checkout window closed / payment failed (browser report)     */
/* ------------------------------------------------------------------------ */

export async function recordCheckoutEvent(deps: CheckoutDeps, body: unknown): Promise<{ orderStatus: OrderStatus }> {
  const input = parse(paymentEventRequestSchema, body);
  const order = await deps.orders.getForCustomer(input.orderId, input.idempotencyKey);
  if (!order) throw new CheckoutError(404, "order_not_found", "We could not find this order.");
  if (order.channel !== "online") throw new CheckoutError(409, "not_online_order", "This order is not an online payment.");

  if (input.kind === "failed") {
    const updated = await deps.orders.markFailed(
      order.id,
      { paymentId: input.error?.paymentId, code: input.error?.code, description: input.error?.description, reason: input.error?.reason },
      "checkout",
    );
    return { orderStatus: updated.orderStatus };
  }
  const updated = await deps.orders.addEvent(order.id, { at: new Date().toISOString(), source: "checkout", type: "checkout_dismissed" });
  return { orderStatus: updated.orderStatus };
}

/* ------------------------------------------------------------------------ */
/* Order on WhatsApp                                                         */
/* ------------------------------------------------------------------------ */

export function whatsAppMessageFor(order: OrderItem): string {
  return buildWhatsAppCartMessage({
    reference: order.id,
    lines: order.items.map((l) => ({
      productName: l.productName,
      productId: l.productId,
      variantId: l.variantId,
      sizeLabel: l.sizeLabel,
      unitPriceInr: l.unitPricePaise / 100,
      quantity: l.quantity,
    })),
    subtotalInr: order.subtotalPaise / 100,
    deliveryInr: order.deliveryPaise / 100,
    totalInr: order.totalPaise / 100,
    customer: order.customer,
  });
}

export async function createWhatsAppEnquiry(
  deps: CheckoutDeps,
  body: unknown,
  ip: string,
): Promise<{ orderId: string; message: string; whatsappUrl: string }> {
  const input = parse(checkoutRequestSchema, body);
  await limitOrThrow(deps, RATE_LIMITS.whatsapp, ip);
  const cart = await pricedOrThrow(deps, input.items);
  let order: OrderItem;
  try {
    ({ order } = await deps.orders.createOrReuse({ idempotencyKey: input.idempotencyKey, channel: "whatsapp", customer: input.customer, cart }));
  } catch (e) {
    if (e instanceof IdempotencyMismatchError) throw new CheckoutError(409, "checkout_key_reused", "Your order details changed. Please try again.");
    throw e;
  }
  if (order.channel !== "whatsapp") throw new CheckoutError(409, "checkout_key_reused", "Your order details changed. Please try again.");
  const message = whatsAppMessageFor(order);
  return { orderId: order.id, message, whatsappUrl: whatsappHref(message) };
}

/* ------------------------------------------------------------------------ */
/* Webhook                                                                  */
/* ------------------------------------------------------------------------ */

export type WebhookResult = { status: "processed" | "duplicate" | "ignored"; outcome: string };

interface WebhookBody {
  event?: string;
  payload?: {
    payment?: { entity?: RazorpayPayment };
    refund?: { entity?: { id?: string; payment_id?: string; amount?: number; currency?: string; status?: string } };
    order?: { entity?: { id?: string; amount?: number; currency?: string; status?: string } };
  };
}

const EVENT_ID = /^[A-Za-z0-9_-]{1,64}$/;
const PAYMENT_EVENTS = ["payment.captured", "order.paid", "payment.failed", "payment.authorized"];
/** Refund events carry the refund and its payment (whose order_id finds our order). */
const REFUND_EVENTS = ["refund.created", "refund.processed", "refund.failed", "payment.refunded"];

function parseRefund(entity: NonNullable<NonNullable<WebhookBody["payload"]>["refund"]>["entity"]): RefundFacts | null {
  if (!entity) return null;
  const status = entity.status === "processed" || entity.status === "failed" ? entity.status : entity.status === "pending" || entity.status === "created" ? "pending" : null;
  if (!status || typeof entity.id !== "string" || !/^rfnd_[A-Za-z0-9]{6,40}$/.test(entity.id)) return null;
  if (typeof entity.payment_id !== "string" || !/^pay_[A-Za-z0-9]{6,40}$/.test(entity.payment_id)) return null;
  if (!Number.isInteger(entity.amount) || (entity.amount as number) <= 0 || typeof entity.currency !== "string") return null;
  return { id: entity.id, paymentId: entity.payment_id, amountPaise: entity.amount as number, currency: entity.currency, status };
}

export async function handleRazorpayWebhook(
  deps: CheckoutDeps,
  rawBody: string,
  signature: string | null,
  eventIdHeader: string | null,
): Promise<WebhookResult> {
  const webhookSecret = deps.razorpay?.config.webhookSecret;
  if (!deps.razorpay || !webhookSecret) throw new CheckoutError(503, "webhook_not_configured", "Webhook is not configured.");
  if (!verifyWebhookSignature(rawBody, signature, webhookSecret)) throw new CheckoutError(400, "invalid_signature", "Invalid signature.");

  let body: WebhookBody;
  try {
    body = JSON.parse(rawBody) as WebhookBody;
  } catch {
    throw new CheckoutError(400, "invalid_body", "Invalid JSON.");
  }

  const eventId = eventIdHeader && EVENT_ID.test(eventIdHeader) ? eventIdHeader : sha256Hex(rawBody);
  if (await deps.orders.isWebhookEventProcessed(eventId)) return { status: "duplicate", outcome: "already_processed" };

  const eventName = String(body.event ?? "unknown");
  const payment = body.payload?.payment?.entity;
  const razorpayOrderId = payment?.order_id ?? body.payload?.order?.entity?.id ?? undefined;

  const relevant = [...PAYMENT_EVENTS, ...REFUND_EVENTS].includes(eventName);
  if (!relevant) {
    await deps.orders.recordWebhookEvent(eventId, eventName, "ignored");
    return { status: "ignored", outcome: "event_not_handled" };
  }

  const order = razorpayOrderId ? await deps.orders.findByRazorpayOrderId(razorpayOrderId) : null;
  if (!order || !payment) {
    await deps.orders.recordWebhookEvent(eventId, eventName, "order_not_found");
    return { status: "ignored", outcome: "order_not_found" };
  }

  let outcome: string;
  if (REFUND_EVENTS.includes(eventName)) {
    const refund = parseRefund(body.payload?.refund?.entity);
    if (!refund) {
      outcome = "refund_missing";
    } else {
      await deps.orders.recordRefund(order.id, refund, "webhook");
      outcome = `refund_${refund.status}`;
    }
  } else if (eventName === "payment.failed") {
    await deps.orders.markFailed(
      order.id,
      { paymentId: payment.id, code: payment.error_code ?? undefined, description: payment.error_description ?? undefined, reason: payment.error_reason ?? undefined },
      "webhook",
    );
    outcome = "payment_failed";
  } else {
    // payment.authorized (automatic capture off): capture it for the stored amount
    // only, never for a paid or cancelled order (see captureIfAuthorized).
    const current = eventName === "payment.authorized" ? await captureIfAuthorized(deps.razorpay.api, order, payment) : payment;
    if (current.status === "captured") {
      const result = await deps.orders.markPaid(order.id, current, "webhook");
      outcome = result.outcome === "rejected" ? `rejected:${result.reason}`.slice(0, 64) : result.outcome;
    } else {
      outcome = `not_captured:${current.status}`.slice(0, 64);
    }
  }

  await deps.orders.recordWebhookEvent(eventId, eventName, outcome, order.id);
  return { status: "processed", outcome };
}
