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

/** Fulfilment status of an order. WhatsApp enquiries have their own status and are never "PAID" automatically. */
export const ORDER_STATUSES = [
  "PENDING",
  "PAYMENT_FAILED",
  "PAID",
  "PROCESSING",
  "SHIPPED",
  "DELIVERED",
  "CANCELLED",
  "WHATSAPP_ENQUIRY",
] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

/** Payment status, set only from server-verified Razorpay data. */
export const PAYMENT_STATUSES = ["CREATED", "FAILED", "CAPTURED", "NOT_APPLICABLE"] as const;
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];

export const ORDER_CHANNELS = ["online", "whatsapp"] as const;
export type OrderChannel = (typeof ORDER_CHANNELS)[number];

/** Labels for people (admin, confirmation page). */
export const ORDER_STATUS_LABEL: Record<OrderStatus, string> = {
  PENDING: "Pending",
  PAYMENT_FAILED: "Payment failed",
  PAID: "Paid",
  PROCESSING: "Processing",
  SHIPPED: "Shipped",
  DELIVERED: "Delivered",
  CANCELLED: "Cancelled",
  WHATSAPP_ENQUIRY: "WhatsApp enquiry · awaiting confirmation",
};
export const PAYMENT_STATUS_LABEL: Record<PaymentStatus, string> = {
  CREATED: "Awaiting payment",
  FAILED: "Failed",
  CAPTURED: "Captured",
  NOT_APPLICABLE: "Not paid online",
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

export const orderEventSchema = z.object({
  at: isoDateTimeSchema,
  source: z.enum(["checkout", "verify", "webhook", "system"]),
  type: z.string().max(64),
  detail: z.string().max(300).optional(),
});
export type OrderEvent = z.infer<typeof orderEventSchema>;
/** Events kept on the order (newest last). */
export const MAX_ORDER_EVENTS = 30;

export const orderItemSchema = baseItemSchema.extend({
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
  GSI1PK: z.literal("ORDERS"),
  GSI1SK: z.string().min(1).max(256),
});
export type OrderItem = z.infer<typeof orderItemSchema>;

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
