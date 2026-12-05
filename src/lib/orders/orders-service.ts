/**
 * Order persistence on the existing single DynamoDB table (via Repository).
 *
 * Safety rules enforced here (not in the routes):
 * - Status changes are read-modify-write with optimistic concurrency
 *   (`version`), retried on conflict, so concurrent verify/webhook calls
 *   cannot overwrite each other.
 * - An order becomes PAID only through markPaid(), only for an online order,
 *   and only for a payment whose status is "captured" and whose order ID,
 *   amount and currency equal what we stored. PAID is never downgraded.
 * - WhatsApp enquiries can never become PAID automatically.
 * - Stock is reduced exactly once, in the same transaction that marks the
 *   order paid.
 */
import { createHash, randomBytes } from "node:crypto";
// The database layer is imported by relative path, like src/lib/db/products-service.ts: the test runner (jiti)
// would otherwise load it, and the AWS SDK it uses, twice (once per path spelling).
import { ENTITY, keys } from "../db/keys";
import { ConflictError, type Repository, type TransactOperation } from "../db/repository";
import { productVariantItemSchema, type ProductVariantItem } from "../db/schemas";
import {
  CURRENCY,
  MAX_ORDER_EVENTS,
  checkoutKeyItemSchema,
  orderItemSchema,
  paymentRefItemSchema,
  webhookEventItemSchema,
  type CustomerDetails,
  type OrderChannel,
  type OrderEvent,
  type OrderItem,
} from "./schemas";
import type { PricedCart } from "./pricing";

export const sha256Hex = (value: string) => createHash("sha256").update(value, "utf8").digest("hex");

const ID_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

/** Unguessable, human-readable order ID, e.g. "LF20261205-7KQ2M9XH4P". */
export function newOrderId(now: Date = new Date()): string {
  const date = now.toISOString().slice(0, 10).replace(/-/g, "");
  const bytes = randomBytes(10);
  let suffix = "";
  for (const b of bytes) suffix += ID_ALPHABET[b % ID_ALPHABET.length];
  return `LF${date}-${suffix}`;
}

/** Hash of what a checkout request asks for, to detect a reused key with different content. */
export function checkoutRequestHash(channel: OrderChannel, customer: CustomerDetails, cart: PricedCart): string {
  return sha256Hex(
    JSON.stringify({
      channel,
      customer,
      items: cart.lines.map((l) => [l.productId, l.variantId, l.quantity, l.unitPricePaise]),
      total: cart.totalPaise,
    }),
  );
}

export interface CapturedPaymentFacts {
  id: string;
  order_id: string | null;
  amount: number;
  currency: string;
  status: string;
  method?: string;
}

export type MarkPaidResult =
  | { outcome: "paid"; order: OrderItem }
  | { outcome: "already_paid"; order: OrderItem }
  | { outcome: "rejected"; order: OrderItem; reason: string };

const MAX_RETRIES = 4;

function event(source: OrderEvent["source"], type: string, detail?: string): OrderEvent {
  return { at: new Date().toISOString(), source, type, ...(detail ? { detail: detail.slice(0, 300) } : {}) };
}

function withEvent(order: OrderItem, e: OrderEvent): OrderEvent[] {
  return [...order.events, e].slice(-MAX_ORDER_EVENTS);
}

export class OrdersService {
  constructor(
    private readonly repo: Repository,
    private readonly hooks: { onStockChanged?: (productIds: string[]) => void } = {},
  ) {}

  async get(orderId: string): Promise<OrderItem | null> {
    return this.repo.get(keys.order(orderId), orderItemSchema);
  }

  /** The order, only if `idempotencyKey` is the key of the checkout that created it. */
  async getForCustomer(orderId: string, idempotencyKey: string): Promise<OrderItem | null> {
    const order = await this.get(orderId);
    if (!order || order.accessHash !== sha256Hex(idempotencyKey)) return null;
    return order;
  }

  async findByCheckoutKey(idempotencyKey: string): Promise<OrderItem | null> {
    const ref = await this.repo.get(keys.checkoutKey(sha256Hex(idempotencyKey)), checkoutKeyItemSchema);
    return ref ? this.get(ref.orderId) : null;
  }

  async findByRazorpayOrderId(razorpayOrderId: string): Promise<OrderItem | null> {
    const ref = await this.repo.get(keys.razorpayOrder(razorpayOrderId), paymentRefItemSchema);
    return ref ? this.get(ref.orderId) : null;
  }

  /**
   * Creates the order for one checkout attempt, or returns the order that
   * attempt already created (same idempotency key). A reused key with a
   * different cart/customer is a conflict.
   */
  async createOrReuse(input: {
    idempotencyKey: string;
    channel: OrderChannel;
    customer: CustomerDetails;
    cart: PricedCart;
  }): Promise<{ order: OrderItem; created: boolean }> {
    const requestHash = checkoutRequestHash(input.channel, input.customer, input.cart);
    const keyHash = sha256Hex(input.idempotencyKey);

    const existing = await this.findByCheckoutKey(input.idempotencyKey);
    if (existing) {
      if (existing.requestHash !== requestHash) throw new IdempotencyMismatchError();
      return { order: existing, created: false };
    }

    const now = new Date();
    const iso = now.toISOString();
    const orderId = newOrderId(now);
    const order = orderItemSchema.parse({
      ...keys.order(orderId),
      ...keys.orderGsi1(iso, orderId),
      entityType: ENTITY.order,
      createdAt: iso,
      updatedAt: iso,
      version: 1,
      id: orderId,
      channel: input.channel,
      orderStatus: input.channel === "whatsapp" ? "WHATSAPP_ENQUIRY" : "PENDING",
      paymentStatus: input.channel === "whatsapp" ? "NOT_APPLICABLE" : "CREATED",
      customer: input.customer,
      items: input.cart.lines,
      subtotalPaise: input.cart.subtotalPaise,
      deliveryPaise: input.cart.deliveryPaise,
      totalPaise: input.cart.totalPaise,
      currency: CURRENCY,
      requestHash,
      accessHash: keyHash,
      stockAdjusted: false,
      events: [event("checkout", input.channel === "whatsapp" ? "whatsapp_enquiry_created" : "order_created")],
    });
    const ref = checkoutKeyItemSchema.parse({
      ...keys.checkoutKey(keyHash),
      entityType: ENTITY.checkoutKey,
      createdAt: iso,
      updatedAt: iso,
      version: 1,
      orderId,
    });

    try {
      await this.repo.transactWrite([
        { type: "put", item: ref, schema: checkoutKeyItemSchema, condition: "not_exists" },
        { type: "put", item: order, schema: orderItemSchema, condition: "not_exists" },
      ]);
      return { order, created: true };
    } catch (e) {
      if (!(e instanceof ConflictError)) throw e;
      // A concurrent request with the same key won the race: use its order.
      const winner = await this.findByCheckoutKey(input.idempotencyKey);
      if (!winner) throw e;
      if (winner.requestHash !== requestHash) throw new IdempotencyMismatchError();
      return { order: winner, created: false };
    }
  }

  /**
   * Stores the Razorpay order ID on our order (once) with its lookup item.
   * Returns the order as stored; if another request attached one first, that one wins.
   */
  async attachRazorpayOrder(orderId: string, razorpayOrderId: string): Promise<OrderItem> {
    for (let attempt = 0; attempt < MAX_RETRIES; attempt++) {
      const order = await this.mustGet(orderId);
      if (order.razorpayOrderId) return order;
      const now = new Date().toISOString();
      const next = orderItemSchema.parse({
        ...order,
        razorpayOrderId,
        version: order.version + 1,
        updatedAt: now,
        events: withEvent(order, event("checkout", "razorpay_order_created", razorpayOrderId)),
      });
      const ref = paymentRefItemSchema.parse({
        ...keys.razorpayOrder(razorpayOrderId),
        entityType: ENTITY.paymentRef,
        createdAt: now,
        updatedAt: now,
        version: 1,
        orderId,
        razorpayOrderId,
      });
      try {
        await this.repo.transactWrite([
          { type: "put", item: next, schema: orderItemSchema, condition: "exists_version", expectedVersion: order.version },
          { type: "put", item: ref, schema: paymentRefItemSchema, condition: "not_exists" },
        ]);
        return next;
      } catch (e) {
        if (!(e instanceof ConflictError)) throw e;
      }
    }
    throw new ConflictError("Could not attach the Razorpay order");
  }

  /**
   * Marks an online order paid from a server-verified captured payment.
   * Idempotent: an already paid order is returned unchanged (a different
   * captured payment is recorded for refund instead).
   */
  async markPaid(orderId: string, payment: CapturedPaymentFacts, source: OrderEvent["source"]): Promise<MarkPaidResult> {
    for (let attempt = 0; attempt < MAX_RETRIES; attempt++) {
      const order = await this.mustGet(orderId);
      const now = new Date().toISOString();

      if (order.channel !== "online" || !order.razorpayOrderId) {
        return { outcome: "rejected", order, reason: "not_an_online_order" };
      }

      const mismatch =
        payment.status !== "captured"
          ? `payment status is ${payment.status}`
          : payment.order_id !== order.razorpayOrderId
            ? "payment belongs to another Razorpay order"
            : payment.amount !== order.totalPaise
              ? `amount ${payment.amount} does not match ${order.totalPaise}`
              : payment.currency !== order.currency
                ? `currency ${payment.currency} does not match`
                : undefined;

      if (order.orderStatus === "PAID" || order.paymentStatus === "CAPTURED") {
        if (payment.id === order.razorpayPaymentId || mismatch) return { outcome: "already_paid", order };
        if (order.extraPaymentIds?.includes(payment.id)) return { outcome: "already_paid", order };
        // A second captured payment for the same order: keep it visible for a refund.
        const next = orderItemSchema.parse({
          ...order,
          extraPaymentIds: [...(order.extraPaymentIds ?? []), payment.id].slice(-10),
          version: order.version + 1,
          updatedAt: now,
          events: withEvent(order, event(source, "extra_payment_captured", payment.id)),
        });
        if (await this.tryReplace(next, order.version)) return { outcome: "already_paid", order: next };
        continue;
      }

      if (mismatch) {
        if (payment.status !== "captured") return { outcome: "rejected", order, reason: mismatch };
        const next = orderItemSchema.parse({
          ...order,
          paymentMismatch: `${payment.id}: ${mismatch}`.slice(0, 300),
          version: order.version + 1,
          updatedAt: now,
          events: withEvent(order, event(source, "payment_mismatch", `${payment.id}: ${mismatch}`)),
        });
        if (await this.tryReplace(next, order.version)) return { outcome: "rejected", order: next, reason: mismatch };
        continue;
      }

      // Stock: reduce each configured stock level once, in the same transaction.
      const stockOps: TransactOperation[] = [];
      const shortages: string[] = [];
      if (!order.stockAdjusted) {
        for (const line of order.items) {
          const variant = await this.repo.get({ pk: keys.product(line.productId).pk, sk: line.variantSk }, productVariantItemSchema);
          if (!variant || variant.stockQuantity === undefined) continue;
          if (variant.stockQuantity < line.quantity) shortages.push(`${line.productName} ${line.sizeLabel}: ordered ${line.quantity}, stock ${variant.stockQuantity}`);
          const updated: ProductVariantItem = { ...variant, stockQuantity: Math.max(0, variant.stockQuantity - line.quantity), version: variant.version + 1, updatedAt: now };
          stockOps.push({
            type: "put",
            item: updated,
            schema: productVariantItemSchema,
            condition: "exists_version",
            expectedVersion: variant.version,
          });
        }
      }

      const paid = (stockAdjusted: boolean, stockIssue?: string) =>
        orderItemSchema.parse({
          ...order,
          orderStatus: "PAID",
          paymentStatus: "CAPTURED",
          razorpayPaymentId: payment.id,
          paymentMethod: payment.method?.slice(0, 32),
          paidAt: now,
          lastPaymentError: undefined,
          stockAdjusted,
          ...(stockIssue ? { stockIssue: stockIssue.slice(0, 300) } : {}),
          version: order.version + 1,
          updatedAt: now,
          events: withEvent(order, event(source, "payment_captured", `${payment.id}${payment.method ? ` (${payment.method})` : ""}`)),
        });

      const next = paid(true, shortages.length ? `Stock was short: ${shortages.join("; ")}` : undefined);
      try {
        await this.repo.transactWrite([
          { type: "put", item: next, schema: orderItemSchema, condition: "exists_version", expectedVersion: order.version },
          ...stockOps,
        ]);
        if (stockOps.length) this.hooks.onStockChanged?.([...new Set(order.items.map((l) => l.productId))]);
        return { outcome: "paid", order: next };
      } catch (e) {
        if (!(e instanceof ConflictError)) throw e;
        // Order or a variant changed meanwhile: retry. On the last attempt record
        // the payment without the stock change rather than lose it.
        if (attempt === MAX_RETRIES - 2) {
          const fresh = await this.mustGet(orderId);
          if (fresh.version === order.version) {
            const fallback = paid(false, "Paid, but stock could not be adjusted automatically (concurrent catalogue change). Adjust it manually.");
            if (await this.tryReplace(fallback, order.version)) return { outcome: "paid", order: fallback };
          }
        }
      }
    }
    throw new ConflictError("Could not record the payment");
  }

  /** Records a failed payment attempt. Never changes a paid order's status. */
  async markFailed(
    orderId: string,
    failure: { paymentId?: string; code?: string; description?: string; reason?: string },
    source: OrderEvent["source"],
  ): Promise<OrderItem> {
    const detail = [failure.paymentId, failure.code, failure.reason, failure.description].filter(Boolean).join(" · ");
    return this.update(orderId, (order, now) => {
      const events = withEvent(order, event(source, "payment_failed", detail));
      if (order.channel !== "online" || (order.orderStatus !== "PENDING" && order.orderStatus !== "PAYMENT_FAILED")) {
        return { ...order, events };
      }
      return {
        ...order,
        orderStatus: "PAYMENT_FAILED",
        paymentStatus: "FAILED",
        lastPaymentError: {
          code: failure.code?.slice(0, 64),
          description: failure.description?.slice(0, 300),
          reason: failure.reason?.slice(0, 120),
          at: now,
        },
        events,
      };
    });
  }

  /** Notes an event on the order without changing its status (e.g. checkout window closed). */
  async addEvent(orderId: string, e: OrderEvent): Promise<OrderItem> {
    return this.update(orderId, (order) => ({ ...order, events: withEvent(order, e) }));
  }

  /** Webhook idempotency: true when this event ID was processed before. */
  async isWebhookEventProcessed(eventId: string): Promise<boolean> {
    return (await this.repo.get(keys.webhookEvent(eventId), webhookEventItemSchema)) !== null;
  }

  async recordWebhookEvent(eventId: string, eventName: string, outcome: string, orderId?: string): Promise<void> {
    const now = new Date().toISOString();
    try {
      await this.repo.create(
        {
          ...keys.webhookEvent(eventId),
          entityType: ENTITY.webhookEvent,
          createdAt: now,
          updatedAt: now,
          version: 1,
          eventId,
          event: eventName.slice(0, 64),
          outcome: outcome.slice(0, 64),
          ...(orderId ? { orderId } : {}),
        },
        webhookEventItemSchema,
      );
    } catch (e) {
      if (!(e instanceof ConflictError)) throw e; // already recorded by a concurrent delivery
    }
  }

  /** Newest orders first (Admin → Orders), via GSI1. */
  async listRecent(options: { limit?: number; cursor?: string } = {}): Promise<{ items: OrderItem[]; cursor?: string }> {
    return this.repo.queryIndex("GSI1", "GSI1PK", "ORDERS", orderItemSchema, {
      sortKeyName: "GSI1SK",
      sortKeyPrefix: "CREATED#",
      limit: options.limit ?? 25,
      cursor: options.cursor,
      scanIndexForward: false,
    });
  }

  /* ------------------------------------------------------------------------ */

  private async mustGet(orderId: string): Promise<OrderItem> {
    const order = await this.get(orderId);
    if (!order) throw new OrderNotFoundError();
    return order;
  }

  private async tryReplace(next: OrderItem, expectedVersion: number): Promise<boolean> {
    try {
      await this.repo.transactWrite([{ type: "put", item: next, schema: orderItemSchema, condition: "exists_version", expectedVersion }]);
      return true;
    } catch (e) {
      if (e instanceof ConflictError) return false;
      throw e;
    }
  }

  private async update(orderId: string, change: (order: OrderItem, nowIso: string) => OrderItem): Promise<OrderItem> {
    for (let attempt = 0; attempt < MAX_RETRIES; attempt++) {
      const order = await this.mustGet(orderId);
      const now = new Date().toISOString();
      const next = orderItemSchema.parse({ ...change(order, now), version: order.version + 1, updatedAt: now });
      if (await this.tryReplace(next, order.version)) return next;
    }
    throw new ConflictError("Order was changed concurrently");
  }
}

export class OrderNotFoundError extends Error {}
export class IdempotencyMismatchError extends Error {
  constructor() {
    super("This checkout key was already used for a different order");
  }
}
