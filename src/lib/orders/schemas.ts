/**
 * Order data model and checkout input validation (pure, no I/O).
 *
 * Amounts are stored in paise (integers) exactly as Razorpay expects them.
 * Browser input never carries a price: only product IDs, variant IDs and
 * quantities. Every amount is calculated on the server (./pricing.ts).
 */
import { z } from "zod";
import { ENTITY } from "../db/keys";
import { baseItemSchema, emailSchema, idSchema, isoDateTimeSchema } from "../db/schemas";
import { MAX_QTY } from "@/lib/storefront/quantity";

/* ----------------------------------------------------------------------------
 * Statuses
 * ------------------------------------------------------------------------- */

/**
 * Order lifecycle (see ./lifecycle.ts for the allowed changes):
 *   online:   PENDING_PAYMENT → (verified payment) CONFIRMED → PROCESSING → PACKED
 *             → SHIPPED → OUT_FOR_DELIVERY → DELIVERED;  PAYMENT_FAILED;  CANCELLED
 *   WhatsApp: WHATSAPP_ENQUIRY → (admin confirms) CONFIRMED → … the same fulfilment steps.
 * WHATSAPP_ENQUIRY keeps WhatsApp orders that nobody has confirmed yet apart
 * from online orders awaiting payment.
 */
export const ORDER_STATUSES = [
  "PENDING_PAYMENT",
  "WHATSAPP_ENQUIRY",
  "CONFIRMED",
  "PROCESSING",
  "PACKED",
  "SHIPPED",
  "OUT_FOR_DELIVERY",
  "DELIVERED",
  "CANCELLED",
  "PAYMENT_FAILED",
] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

/**
 * Payment status. Online orders: set only from server-verified Razorpay data
 * (payment and refund webhooks). WhatsApp orders: PAID only when an admin
 * records an offline UPI/cash payment (kept separate from Razorpay fields).
 */
export const PAYMENT_STATUSES = ["PENDING", "PAID", "FAILED", "REFUNDED", "PARTIALLY_REFUNDED"] as const;
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];

/** Payment received (possibly refunded since): the order was paid at some point. */
export const PAID_LIKE: readonly PaymentStatus[] = ["PAID", "PARTIALLY_REFUNDED", "REFUNDED"];
export const isPaidLike = (s: PaymentStatus) => PAID_LIKE.includes(s);

/**
 * Values written before the lifecycle change (production data from the first
 * checkout release). They are translated whenever an order is read, and the
 * new value is stored the next time the order is written (or by the backfill).
 */
export const LEGACY_ORDER_STATUS: Readonly<Record<string, OrderStatus>> = { PENDING: "PENDING_PAYMENT", PAID: "CONFIRMED" };
export const LEGACY_PAYMENT_STATUS: Readonly<Record<string, PaymentStatus>> = { CREATED: "PENDING", CAPTURED: "PAID", NOT_APPLICABLE: "PENDING" };

export const ORDER_CHANNELS = ["online", "whatsapp"] as const;
export type OrderChannel = (typeof ORDER_CHANNELS)[number];

/** Labels for people (admin, confirmation and tracking pages). */
export const ORDER_STATUS_LABEL: Record<OrderStatus, string> = {
  PENDING_PAYMENT: "Pending payment",
  WHATSAPP_ENQUIRY: "WhatsApp order · awaiting confirmation",
  CONFIRMED: "Confirmed",
  PROCESSING: "Processing",
  PACKED: "Packed",
  SHIPPED: "Shipped",
  OUT_FOR_DELIVERY: "Out for delivery",
  DELIVERED: "Delivered",
  CANCELLED: "Cancelled",
  PAYMENT_FAILED: "Payment failed",
};
export const PAYMENT_STATUS_LABEL: Record<PaymentStatus, string> = {
  PENDING: "Pending",
  PAID: "Paid",
  FAILED: "Failed",
  REFUNDED: "Refunded",
  PARTIALLY_REFUNDED: "Partially refunded",
};

/** Free delivery on all orders (confirmed by Luftansa, 5 Dec 2026). */
export const DELIVERY_FEE_PAISE = 0;
export const CURRENCY = "INR" as const;
/** Distinct cart lines per order. */
export const MAX_CART_LINES = 20;

/* ----------------------------------------------------------------------------
 * Customer and cart input
 * ------------------------------------------------------------------------- */

export const INDIAN_STATES = [
  "Andaman and Nicobar Islands",
  "Andhra Pradesh",
  "Arunachal Pradesh",
  "Assam",
  "Bihar",
  "Chandigarh",
  "Chhattisgarh",
  "Dadra and Nagar Haveli and Daman and Diu",
  "Delhi",
  "Goa",
  "Gujarat",
  "Haryana",
  "Himachal Pradesh",
  "Jammu and Kashmir",
  "Jharkhand",
  "Karnataka",
  "Kerala",
  "Ladakh",
  "Lakshadweep",
  "Madhya Pradesh",
  "Maharashtra",
  "Manipur",
  "Meghalaya",
  "Mizoram",
  "Nagaland",
  "Odisha",
  "Puducherry",
  "Punjab",
  "Rajasthan",
  "Sikkim",
  "Tamil Nadu",
  "Telangana",
  "Tripura",
  "Uttar Pradesh",
  "Uttarakhand",
  "West Bengal",
] as const;

/** Single-line text: no control characters, whitespace collapsed (safe inside a WhatsApp message). */
const line = (min: number, max: number, label: string) =>
  z
    .string()
    .transform((v) => v.replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim())
    .pipe(z.string().min(min, `${label} is required`).max(max, `${label} is too long`));

/** Indian mobile number: accepts +91 / 91 / 0 prefixes, spaces and dashes; stored as 10 digits. */
export const indianMobileSchema = z
  .string()
  .transform((v) => v.replace(/[\s()-]/g, "").replace(/^(\+91|0091|91|0)(?=\d{10}$)/, ""))
  .pipe(z.string().regex(/^[6-9]\d{9}$/, "Enter a valid 10-digit Indian mobile number"));

export const pincodeSchema = z
  .string()
  .transform((v) => v.replace(/\s/g, ""))
  .pipe(z.string().regex(/^[1-9]\d{5}$/, "Enter a valid 6-digit PIN code"));

export const customerSchema = z.object({
  name: line(2, 80, "Full name"),
  phone: indianMobileSchema,
  email: z.string().trim().pipe(emailSchema),
  addressLine1: line(5, 160, "Address"),
  addressLine2: line(0, 160, "Address line 2").optional().default(""),
  city: line(2, 60, "City"),
  state: z.enum(INDIAN_STATES, { error: "Select your state" }),
  pincode: pincodeSchema,
});
export type CustomerDetails = z.infer<typeof customerSchema>;
export type CustomerInput = z.input<typeof customerSchema>;

/** Variant IDs as stored (e.g. "30ml", "00030", "v_k9f2b8x1"). */
const variantIdSchema = z.string().regex(/^[A-Za-z0-9_-]{1,64}$/, "Invalid size");

export const cartLineInputSchema = z.object({
  productId: idSchema,
  variantId: variantIdSchema,
  quantity: z.number().int().min(1).max(MAX_QTY),
});
export type CartLineInput = z.infer<typeof cartLineInputSchema>;

export const cartInputSchema = z.array(cartLineInputSchema).min(1, "Your bag is empty").max(MAX_CART_LINES);

/**
 * Client idempotency key: a random UUID the browser keeps for one checkout
 * attempt. It also acts as the secret that lets that browser view the order
 * (only its SHA-256 hash is stored).
 */
export const idempotencyKeySchema = z.string().regex(/^[A-Za-z0-9-]{20,64}$/, "Invalid checkout key");

export const checkoutRequestSchema = z.object({
  idempotencyKey: idempotencyKeySchema,
  customer: customerSchema,
  items: cartInputSchema,
});
export type CheckoutRequest = z.infer<typeof checkoutRequestSchema>;

export const quoteRequestSchema = z.object({ items: cartInputSchema });

const razorpayOrderIdSchema = z.string().regex(/^order_[A-Za-z0-9]{6,40}$/, "Invalid Razorpay order");
const razorpayPaymentIdSchema = z.string().regex(/^pay_[A-Za-z0-9]{6,40}$/, "Invalid Razorpay payment");
export const orderIdSchema = z.string().regex(/^LF[0-9]{8}-[A-Z0-9]{10}$/, "Invalid order");

export const verifyRequestSchema = z.object({
  orderId: orderIdSchema,
  idempotencyKey: idempotencyKeySchema,
  razorpay_order_id: razorpayOrderIdSchema,
  razorpay_payment_id: razorpayPaymentIdSchema,
  razorpay_signature: z.string().regex(/^[a-f0-9]{64}$/i, "Invalid signature"),
});
export type VerifyRequest = z.infer<typeof verifyRequestSchema>;

const shortText = (max: number) =>
  z
    .string()
    .transform((v) => v.slice(0, max))
    .optional();

export const paymentEventRequestSchema = z.object({
  orderId: orderIdSchema,
  idempotencyKey: idempotencyKeySchema,
  kind: z.enum(["dismissed", "failed"]),
  error: z
    .object({
      code: shortText(64),
      description: shortText(300),
      reason: shortText(120),
      source: shortText(64),
      step: shortText(64),
      paymentId: razorpayPaymentIdSchema.optional().catch(undefined),
    })
    .optional(),
});
export type PaymentEventRequest = z.infer<typeof paymentEventRequestSchema>;

/* ----------------------------------------------------------------------------
 * Stored items
 * ------------------------------------------------------------------------- */

export const orderLineSchema = z.object({
  productId: idSchema,
  variantId: variantIdSchema,
  /** Sort key of the variant item, for the stock adjustment once paid. */
  variantSk: z.string().min(1).max(128),
  /** Customer-facing product name (e.g. "Black Velvet Roll-On"). */
  productName: z.string().min(1).max(160),
  /** Fragrance name (e.g. "Black Velvet"). */
  fragrance: z.string().min(1).max(120),
  /** Product type, e.g. "Perfume" or "Roll-On". */
  productType: z.string().max(64),
  /** Bottle size label, e.g. "50 ml". */
  sizeLabel: z.string().min(1).max(64),
  unitPricePaise: z.number().int().min(100),
  quantity: z.number().int().min(1).max(MAX_QTY),
  lineTotalPaise: z.number().int().min(100),
});
export type OrderLine = z.infer<typeof orderLineSchema>;

/** Who or what caused a change. "checkout"/"verify"/"tracking" are the customer's browser, "webhook" is Razorpay. */
export const EVENT_SOURCES = ["checkout", "verify", "webhook", "system", "admin", "tracking"] as const;
export type EventSource = (typeof EVENT_SOURCES)[number];

/**
 * Event embedded in the order item. Written by the first checkout release
 * only (read-only now): every change is stored as its own history item
 * (orderHistoryItemSchema).
 */
export const orderEventSchema = z.object({
  at: isoDateTimeSchema,
  source: z.enum(EVENT_SOURCES),
  type: z.string().max(64),
  detail: z.string().max(300).optional(),
});
export type OrderEvent = z.infer<typeof orderEventSchema>;
/** Legacy embedded events kept on an order. */
export const MAX_ORDER_EVENTS = 30;

/** Courier details entered by an admin (never generated). */
const dateOnlySchema = z.iso.date();
export const shipmentSchema = z
  .object({
    courier: line(2, 80, "Courier company"),
    trackingNumber: z
      .string()
      .trim()
      .regex(/^[A-Za-z0-9][A-Za-z0-9 ._/-]{2,59}$/, "Enter a valid tracking number"),
    trackingUrl: z
      .url({ protocol: /^https$/, error: "Enter an https:// tracking link" })
      .max(500)
      .optional(),
    dispatchDate: dateOnlySchema,
    estimatedDeliveryDate: dateOnlySchema.optional(),
  })
  .refine((s) => !s.estimatedDeliveryDate || s.estimatedDeliveryDate >= s.dispatchDate, {
    message: "Estimated delivery cannot be before dispatch",
    path: ["estimatedDeliveryDate"],
  });
export type Shipment = z.infer<typeof shipmentSchema>;
export type ShipmentInput = z.input<typeof shipmentSchema>;

/** WhatsApp orders only: a payment received outside Razorpay, recorded by an admin. */
export const OFFLINE_PAYMENT_METHODS = ["UPI", "CASH"] as const;
export const offlinePaymentInputSchema = z.object({
  method: z.enum(OFFLINE_PAYMENT_METHODS),
  /** UPI transaction ID / receipt note. */
  reference: line(0, 80, "Reference").optional(),
  receivedOn: dateOnlySchema,
});
export type OfflinePaymentInput = z.input<typeof offlinePaymentInputSchema>;
export const offlinePaymentSchema = offlinePaymentInputSchema.extend({
  amountPaise: z.number().int().min(100),
  recordedBy: emailSchema,
  recordedAt: isoDateTimeSchema,
});
export type OfflinePayment = z.infer<typeof offlinePaymentSchema>;

/** A Razorpay refund, as reported by a signed webhook. */
export const refundRecordSchema = z.object({
  id: z.string().regex(/^rfnd_[A-Za-z0-9]{6,40}$/),
  paymentId: razorpayPaymentIdSchema,
  amountPaise: z.number().int().min(1),
  status: z.enum(["pending", "processed", "failed"]),
  /** True for a refund of an extra (duplicate) payment: it does not change the order's payment status. */
  extraPayment: z.boolean().default(false),
  at: isoDateTimeSchema,
});
export type RefundRecord = z.infer<typeof refundRecordSchema>;

/** Stock actually taken for a line (restored exactly once on cancellation). */
export const stockDeductionSchema = z.object({
  productId: idSchema,
  variantSk: z.string().min(1).max(128),
  quantity: z.number().int().min(0),
});
export type StockDeduction = z.infer<typeof stockDeductionSchema>;

const orderObjectSchema = baseItemSchema.extend({
  entityType: z.literal(ENTITY.order),
  id: orderIdSchema,
  channel: z.enum(ORDER_CHANNELS),
  orderStatus: z.enum(ORDER_STATUSES),
  paymentStatus: z.enum(PAYMENT_STATUSES),
  customer: customerSchema,
  items: z.array(orderLineSchema).min(1).max(MAX_CART_LINES),
  subtotalPaise: z.number().int().min(100),
  deliveryPaise: z.number().int().min(0),
  totalPaise: z.number().int().min(100),
  currency: z.literal(CURRENCY),
  /** SHA-256 of the checkout request (customer + items), to detect a reused key with different content. */
  requestHash: z.string().regex(/^[a-f0-9]{64}$/),
  /** SHA-256 of the client's idempotency key: the browser that placed the order can view it. */
  accessHash: z.string().regex(/^[a-f0-9]{64}$/),
  razorpayOrderId: razorpayOrderIdSchema.optional(),
  razorpayPaymentId: razorpayPaymentIdSchema.optional(),
  paymentMethod: z.string().max(32).optional(),
  paidAt: isoDateTimeSchema.optional(),
  lastPaymentError: z
    .object({ code: z.string().max(64).optional(), description: z.string().max(300).optional(), reason: z.string().max(120).optional(), at: isoDateTimeSchema })
    .optional(),
  /** Stock was reduced for this paid order (exactly once). */
  stockAdjusted: z.boolean().default(false),
  /** Needs attention: paid but stock was short / could not be adjusted. */
  stockIssue: z.string().max(300).optional(),
  /** Needs attention: a second captured payment for an already paid order (refund it). */
  extraPaymentIds: z.array(razorpayPaymentIdSchema).max(10).optional(),
  /** Needs attention: a payment whose amount/currency/order did not match. */
  paymentMismatch: z.string().max(300).optional(),
  events: z.array(orderEventSchema).max(MAX_ORDER_EVENTS).default([]),
  /** Customer record this order belongs to (derived from the mobile number). */
  customerId: z.string().regex(/^IN[6-9]\d{9}$/),
  /** When each status was first reached (timeline; never invented). */
  statusTimes: z.partialRecord(z.enum(ORDER_STATUSES), isoDateTimeSchema).default({}),
  shipment: shipmentSchema.optional(),
  /** WhatsApp orders only. Never set together with Razorpay payment fields. */
  offlinePayment: offlinePaymentSchema.optional(),
  refunds: z.array(refundRecordSchema).max(20).default([]),
  /** Sum of processed refunds of the order's own payment. */
  refundedPaise: z.number().int().min(0).default(0),
  /** Stock taken for this order; absent on orders paid before deductions were recorded. */
  stockDeductions: z.array(stockDeductionSchema).max(MAX_CART_LINES).optional(),
  stockRestored: z.boolean().default(false),
  cancellation: z.object({ reason: z.string().min(3).max(300), at: isoDateTimeSchema, by: z.string().max(254) }).optional(),
  /** Needs attention: refund or payment problem to resolve in the Razorpay Dashboard. */
  paymentAttention: z.string().max(300).optional(),
  GSI1PK: z.literal("ORDERS"),
  GSI1SK: z.string().min(1).max(256),
  GSI2PK: z.string().min(1).max(256),
  GSI2SK: z.string().min(1).max(256),
});

/** Mobile number → customer record ID. */
export const customerIdFor = (phone: string) => `IN${phone}`;

/*
 * Storage format (expand/contract, so a rollback to the first checkout
 * release stays possible):
 *   lifecycleStatus / lifecyclePayment  the current values (this model)
 *   orderStatus / paymentStatus         the closest FIRST-RELEASE value, kept up to date on every write,
 *                                       so that release can still read and act on every order
 * The first release ignores the attributes it does not know. A later release
 * may stop writing the legacy pair once rollback past this one is ruled out.
 */
export type LegacyOrderStatus = "PENDING" | "PAYMENT_FAILED" | "PAID" | "PROCESSING" | "SHIPPED" | "DELIVERED" | "CANCELLED" | "WHATSAPP_ENQUIRY";
export type LegacyPaymentStatus = "CREATED" | "FAILED" | "CAPTURED" | "NOT_APPLICABLE";

/**
 * First-release equivalent of a status. Chosen so that release behaves
 * correctly: a paid online order reads as paid ("CAPTURED" → no new charge,
 * no second capture), a WhatsApp order is never paid, closed orders stay closed.
 */
export function legacyOrderStatus(status: OrderStatus, channel: OrderChannel): LegacyOrderStatus {
  switch (status) {
    case "PENDING_PAYMENT":
      return "PENDING";
    case "CONFIRMED":
      return channel === "online" ? "PAID" : "PROCESSING";
    case "PACKED":
      return "PROCESSING";
    case "OUT_FOR_DELIVERY":
      return "SHIPPED";
    default:
      return status;
  }
}
export function legacyPaymentStatus(status: PaymentStatus, channel: OrderChannel): LegacyPaymentStatus {
  if (channel === "whatsapp") return "NOT_APPLICABLE"; // the first release never treats a WhatsApp order as paid
  switch (status) {
    case "PENDING":
      return "CREATED";
    case "FAILED":
      return "FAILED";
    default:
      return "CAPTURED"; // PAID, PARTIALLY_REFUNDED, REFUNDED: money was captured
  }
}

/**
 * Brings a stored order up to the current model before validation: takes the
 * lifecycle attributes when present, otherwise translates first-release
 * status values; derives the status index (GSI2), the customer ID and the
 * first status times from facts already stored. Idempotent.
 */
export function normalizeStoredOrder(raw: unknown): unknown {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return raw;
  const o: Record<string, unknown> = { ...(raw as Record<string, unknown>) };
  if (typeof o.lifecycleStatus === "string") o.orderStatus = o.lifecycleStatus;
  else if (typeof o.orderStatus === "string" && LEGACY_ORDER_STATUS[o.orderStatus]) o.orderStatus = LEGACY_ORDER_STATUS[o.orderStatus];
  if (typeof o.lifecyclePayment === "string") o.paymentStatus = o.lifecyclePayment;
  else if (typeof o.paymentStatus === "string" && LEGACY_PAYMENT_STATUS[o.paymentStatus]) o.paymentStatus = LEGACY_PAYMENT_STATUS[o.paymentStatus];
  delete o.lifecycleStatus;
  delete o.lifecyclePayment;
  if (typeof o.orderStatus === "string" && typeof o.createdAt === "string" && typeof o.id === "string" && /^[A-Z_]+$/.test(o.orderStatus)) {
    o.GSI2PK = `ORDER_STATUS#${o.orderStatus}`;
    o.GSI2SK = `CREATED#${o.createdAt}#${o.id}`;
  }
  const customer = o.customer as { phone?: unknown } | undefined;
  if (o.customerId === undefined && typeof customer?.phone === "string") o.customerId = customerIdFor(customer.phone);
  if (o.statusTimes === undefined && typeof o.createdAt === "string") {
    const times: Record<string, string> = { [o.channel === "whatsapp" ? "WHATSAPP_ENQUIRY" : "PENDING_PAYMENT"]: o.createdAt };
    if (typeof o.paidAt === "string" && o.channel === "online") times.CONFIRMED = o.paidAt;
    o.statusTimes = times;
  }
  return o;
}

/** Reads a stored order (either format) as the current model. */
export const orderItemSchema = z.preprocess(normalizeStoredOrder, orderObjectSchema);

/** The stored form of an order (see "Storage format" above). */
export function toStoredOrder(order: OrderItem): Record<string, unknown> {
  return {
    ...order,
    lifecycleStatus: order.orderStatus,
    lifecyclePayment: order.paymentStatus,
    orderStatus: legacyOrderStatus(order.orderStatus, order.channel),
    paymentStatus: legacyPaymentStatus(order.paymentStatus, order.channel),
  };
}

/**
 * Schema for WRITING an order: validates the current model, then outputs the
 * stored form. Typed as the model because the repository only validates and
 * writes what the schema returns.
 */
export const orderWriteSchema = orderObjectSchema.transform(toStoredOrder) as unknown as z.ZodType<z.infer<typeof orderObjectSchema>>;

export type OrderItem = z.infer<typeof orderObjectSchema>;

/** One entry of an order's activity history: ORDER#<id> / EVENT#<iso>#<uid>. */
export const orderHistoryItemSchema = baseItemSchema.extend({
  entityType: z.literal(ENTITY.orderEvent),
  orderId: orderIdSchema,
  at: isoDateTimeSchema,
  source: z.enum(EVENT_SOURCES),
  /** Admin email for admin changes. */
  actor: z.string().max(254).optional(),
  action: z.string().min(1).max(64),
  fromStatus: z.enum(ORDER_STATUSES).optional(),
  toStatus: z.enum(ORDER_STATUSES).optional(),
  fromPayment: z.enum(PAYMENT_STATUSES).optional(),
  toPayment: z.enum(PAYMENT_STATUSES).optional(),
  detail: z.string().max(300).optional(),
});
export type OrderHistoryItem = z.infer<typeof orderHistoryItemSchema>;

/* ----------------------------------------------------------------------------
 * Customers (derived from orders; there is no customer login)
 * ------------------------------------------------------------------------- */

export const customerProfileItemSchema = baseItemSchema.extend({
  entityType: z.literal(ENTITY.customer),
  id: z.string().regex(/^IN[6-9]\d{9}$/),
  phone: z.string().regex(/^[6-9]\d{9}$/),
  /** Name and email from the customer's most recent order. */
  name: z.string().min(1).max(80),
  email: emailSchema.optional(),
  firstOrderAt: isoDateTimeSchema,
  lastOrderAt: isoDateTimeSchema,
  lastOrderId: orderIdSchema,
  orderCount: z.number().int().min(0),
  GSI1PK: z.literal("CUSTOMERS"),
  GSI1SK: z.string().min(1).max(256),
});
export type CustomerProfileItem = z.infer<typeof customerProfileItemSchema>;

export const customerOrderItemSchema = baseItemSchema.extend({
  entityType: z.literal(ENTITY.customerOrder),
  customerId: z.string().regex(/^IN[6-9]\d{9}$/),
  orderId: orderIdSchema,
  channel: z.enum(ORDER_CHANNELS),
});
export type CustomerOrderItem = z.infer<typeof customerOrderItemSchema>;

/* ----------------------------------------------------------------------------
 * Returns and refund requests
 * ------------------------------------------------------------------------- */

/** RETURN: the customer sends goods back. REFUND: an admin-recorded refund request (e.g. a cancelled paid order). */
export const RETURN_REQUEST_TYPES = ["RETURN", "REFUND"] as const;
export const RETURN_REQUEST_STATUSES = ["REQUESTED", "APPROVED", "REJECTED", "COMPLETED"] as const;
export type ReturnRequestStatus = (typeof RETURN_REQUEST_STATUSES)[number];
export const RETURN_REQUEST_STATUS_LABEL: Record<ReturnRequestStatus, string> = {
  REQUESTED: "Requested",
  APPROVED: "Approved",
  REJECTED: "Rejected",
  COMPLETED: "Completed",
};

export const returnRequestIdSchema = z.string().regex(/^RR[0-9]{8}-[A-Z0-9]{8}$/, "Invalid request");

export const returnLineSchema = z.object({
  productId: idSchema,
  variantId: variantIdSchema,
  quantity: z.number().int().min(1).max(MAX_QTY),
});

export const customerReturnInputSchema = z.object({
  reason: z
    .string()
    .transform((v) => v.replace(/[\u0000-\u0008\u000b-\u001f\u007f]+/g, " ").trim())
    .pipe(z.string().min(10, "Please tell us a little more (at least 10 characters)").max(1000, "Please keep it under 1000 characters")),
  items: z.array(returnLineSchema).min(1, "Select at least one item").max(MAX_CART_LINES),
});
export type CustomerReturnInput = z.input<typeof customerReturnInputSchema>;

export const refundRequestInputSchema = z.object({
  reason: line(3, 300, "Reason"),
  amountPaise: z.number().int().min(100),
});
export type RefundRequestInput = z.input<typeof refundRequestInputSchema>;

export const returnRequestItemSchema = baseItemSchema.extend({
  entityType: z.literal(ENTITY.returnRequest),
  id: returnRequestIdSchema,
  orderId: orderIdSchema,
  type: z.enum(RETURN_REQUEST_TYPES),
  status: z.enum(RETURN_REQUEST_STATUSES),
  reason: z.string().min(3).max(1000),
  items: z.array(returnLineSchema).max(MAX_CART_LINES).default([]),
  /** Refund amount requested or approved (paise); for RETURN, set by the admin on approval. */
  refundAmountPaise: z.number().int().min(0).optional(),
  requestedVia: z.enum(["tracking", "admin"]),
  requestedBy: z.string().max(254).optional(),
  decision: z.object({ by: z.string().max(254), at: isoDateTimeSchema, note: z.string().max(500).optional() }).optional(),
  completedAt: isoDateTimeSchema.optional(),
  GSI1PK: z.literal("RETURNS"),
  GSI1SK: z.string().min(1).max(256),
});
export type ReturnRequestItem = z.infer<typeof returnRequestItemSchema>;

/**
 * Return policy settings (SETTINGS / RETURNS). The business has not set a
 * return period yet: with no stored settings, customers may request a return
 * for any delivered order and every request needs an admin decision.
 */
export const returnSettingsSchema = z.object({
  customerRequestsEnabled: z.boolean().default(true),
  /** Days after delivery a customer may request a return; null = no automatic limit. */
  windowDays: z.number().int().min(1).max(365).nullable().default(null),
});
export type ReturnSettings = z.infer<typeof returnSettingsSchema>;
export const returnSettingsItemSchema = baseItemSchema.extend({ entityType: z.literal(ENTITY.returnSettings), ...returnSettingsSchema.shape });
export type ReturnSettingsItem = z.infer<typeof returnSettingsItemSchema>;

export const checkoutKeyItemSchema = baseItemSchema.extend({
  entityType: z.literal(ENTITY.checkoutKey),
  orderId: orderIdSchema,
});
export type CheckoutKeyItem = z.infer<typeof checkoutKeyItemSchema>;

export const paymentRefItemSchema = baseItemSchema.extend({
  entityType: z.literal(ENTITY.paymentRef),
  orderId: orderIdSchema,
  razorpayOrderId: razorpayOrderIdSchema,
});
export type PaymentRefItem = z.infer<typeof paymentRefItemSchema>;

export const webhookEventItemSchema = baseItemSchema.extend({
  entityType: z.literal(ENTITY.webhookEvent),
  eventId: z.string().min(1).max(64),
  event: z.string().max(64),
  orderId: orderIdSchema.optional(),
  outcome: z.string().max(64),
});
export type WebhookEventItem = z.infer<typeof webhookEventItemSchema>;

export const rateLimitItemSchema = baseItemSchema.extend({
  entityType: z.literal(ENTITY.rateLimit),
  count: z.number().int().min(0),
  /** Epoch seconds; usable as a DynamoDB TTL attribute. */
  expiresAt: z.number().int(),
});
export type RateLimitItem = z.infer<typeof rateLimitItemSchema>;

/** Formats paise as rupees (e.g. 63000 → "₹630"). */
export function paiseToInr(paise: number): number {
  return paise / 100;
}
