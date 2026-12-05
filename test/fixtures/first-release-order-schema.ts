/**
 * The stored-order schema of the FIRST checkout release (commit 46f401c, the
 * code production runs before the order-management update), copied verbatim
 * except that shared field schemas are imported. Used to prove that orders
 * written by the new code can still be read, and acted on correctly, if
 * production is rolled back to that release.
 */
import { z } from "zod";
import { ENTITY } from "../../src/lib/db/keys";
import { baseItemSchema, idSchema, isoDateTimeSchema } from "../../src/lib/db/schemas";
import { customerSchema, CURRENCY, MAX_CART_LINES, orderIdSchema } from "../../src/lib/orders/schemas";
import { MAX_QTY } from "../../src/lib/storefront/quantity";

const ORDER_STATUSES = ["PENDING", "PAYMENT_FAILED", "PAID", "PROCESSING", "SHIPPED", "DELIVERED", "CANCELLED", "WHATSAPP_ENQUIRY"] as const;
const PAYMENT_STATUSES = ["CREATED", "FAILED", "CAPTURED", "NOT_APPLICABLE"] as const;
const ORDER_CHANNELS = ["online", "whatsapp"] as const;
const variantIdSchema = z.string().regex(/^[A-Za-z0-9_-]{1,64}$/, "Invalid size");
const razorpayOrderIdSchema = z.string().regex(/^order_[A-Za-z0-9]{6,40}$/, "Invalid Razorpay order");
const razorpayPaymentIdSchema = z.string().regex(/^pay_[A-Za-z0-9]{6,40}$/, "Invalid Razorpay payment");

const orderLineSchema = z.object({
  productId: idSchema,
  variantId: variantIdSchema,
  variantSk: z.string().min(1).max(128),
  productName: z.string().min(1).max(160),
  fragrance: z.string().min(1).max(120),
  productType: z.string().max(64),
  sizeLabel: z.string().min(1).max(64),
  unitPricePaise: z.number().int().min(100),
  quantity: z.number().int().min(1).max(MAX_QTY),
  lineTotalPaise: z.number().int().min(100),
});

const orderEventSchema = z.object({
  at: isoDateTimeSchema,
  source: z.enum(["checkout", "verify", "webhook", "system"]),
  type: z.string().max(64),
  detail: z.string().max(300).optional(),
});

export const firstReleaseOrderSchema = baseItemSchema.extend({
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
  requestHash: z.string().regex(/^[a-f0-9]{64}$/),
  accessHash: z.string().regex(/^[a-f0-9]{64}$/),
  razorpayOrderId: razorpayOrderIdSchema.optional(),
  razorpayPaymentId: razorpayPaymentIdSchema.optional(),
  paymentMethod: z.string().max(32).optional(),
  paidAt: isoDateTimeSchema.optional(),
  lastPaymentError: z
    .object({ code: z.string().max(64).optional(), description: z.string().max(300).optional(), reason: z.string().max(120).optional(), at: isoDateTimeSchema })
    .optional(),
  stockAdjusted: z.boolean().default(false),
  stockIssue: z.string().max(300).optional(),
  extraPaymentIds: z.array(razorpayPaymentIdSchema).max(10).optional(),
  paymentMismatch: z.string().max(300).optional(),
  events: z.array(orderEventSchema).max(30).default([]),
  GSI1PK: z.literal("ORDERS"),
  GSI1SK: z.string().min(1).max(256),
});
export type FirstReleaseOrder = z.infer<typeof firstReleaseOrderSchema>;

/** How the first release decides an order is paid (checkout.ts / orders-service.ts in 46f401c). */
export const firstReleaseTreatsAsPaid = (o: FirstReleaseOrder) => o.orderStatus === "PAID" || o.paymentStatus === "CAPTURED";
/** Whether the first release would let the shopper pay again (startOnlineCheckout in 46f401c). */
export const firstReleaseAllowsPayment = (o: FirstReleaseOrder) => !firstReleaseTreatsAsPaid(o) && (o.orderStatus === "PENDING" || o.orderStatus === "PAYMENT_FAILED");
