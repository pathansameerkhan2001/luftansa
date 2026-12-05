/**
 * Order persistence on the existing single DynamoDB table (via Repository).
 *
 * Safety rules enforced here (not in the routes):
 * - Every change goes through change(): read, modify, then ONE transaction
 *   writing the order (version-checked), its history entries and any stock
 *   or audit items. Conflicts are retried, so concurrent verify/webhook/admin
 *   calls cannot overwrite each other, and a change is never stored without
 *   its history (or the other way round).
 * - An online order becomes paid only through markPaid(), for a payment whose
 *   status is "captured" and whose order ID, amount and currency equal what we
 *   stored. A paid order is never set back to unpaid; refunds come only from
 *   signed Razorpay webhooks (recordRefund).
 * - A WhatsApp order is paid only when an admin records an offline payment,
 *   kept apart from the Razorpay fields.
 * - Stock is taken once (stockAdjusted) in the same transaction that confirms
 *   the order, and given back once (stockRestored) when an unshipped order is
 *   cancelled, using the recorded deductions.
 * - Admin status changes follow ./lifecycle.ts and never touch payment status.
 */
import { createHash, randomBytes, randomUUID } from "node:crypto";
// The database layer is imported by relative path, like src/lib/db/products-service.ts: the test runner (jiti)
// would otherwise load it, and the AWS SDK it uses, twice (once per path spelling).
import { AuditService } from "../db/audit";
import { ENTITY, keys, SK_PREFIX } from "../db/keys";
import { ConflictError, type Repository, type TransactOperation } from "../db/repository";
import { auditEntrySchema } from "../db/schemas";
import { planStockDeduction, planStockRestore } from "./inventory";
import { adminTransitionProblem, SHIPMENT_EDITABLE, UNSHIPPED_CONFIRMED, FULFILMENT_STATUSES } from "./lifecycle";
import {
  CURRENCY,
  checkoutKeyItemSchema,
  customerIdFor,
  customerOrderItemSchema,
  customerProfileItemSchema,
  isPaidLike,
  offlinePaymentInputSchema,
  orderHistoryItemSchema,
  orderItemSchema,
  orderWriteSchema,
  paymentRefItemSchema,
  shipmentSchema,
  webhookEventItemSchema,
  ORDER_STATUS_LABEL,
  ORDER_STATUSES,
  type CustomerDetails,
  type CustomerProfileItem,
  type EventSource,
  type OfflinePaymentInput,
  type OrderChannel,
  type OrderEvent,
  type OrderHistoryItem,
  type OrderItem,
  type OrderStatus,
  type PaymentStatus,
  type RefundRecord,
  type ShipmentInput,
} from "./schemas";
import type { PricedCart } from "./pricing";

export const sha256Hex = (value: string) => createHash("sha256").update(value, "utf8").digest("hex");

const ID_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

/** Random suffix from an unambiguous alphabet. */
export function randomCode(length: number): string {
  let out = "";
  for (const b of randomBytes(length)) out += ID_ALPHABET[b % ID_ALPHABET.length];
  return out;
}

/** Unguessable, human-readable order ID, e.g. "LF20261205-7KQ2M9XH4P". */
export function newOrderId(now: Date = new Date()): string {
  return `LF${now.toISOString().slice(0, 10).replace(/-/g, "")}-${randomCode(10)}`;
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

/** A refund as reported by a signed Razorpay webhook. */
export interface RefundFacts {
  id: string;
  paymentId: string;
  amountPaise: number;
  currency: string;
  status: RefundRecord["status"];
}

/** The signed-in administrator making a change. */
export interface AdminActor {
  email: string;
}

/** One history entry to store with a change. */
export interface HistoryInput {
  source: EventSource;
  action: string;
  actor?: string;
  detail?: string;
  fromStatus?: OrderStatus;
  toStatus?: OrderStatus;
  fromPayment?: PaymentStatus;
  toPayment?: PaymentStatus;
}

/** History entry for display (stored items plus events embedded by the first release). */
export type OrderHistoryEntry = Pick<OrderHistoryItem, "at" | "source" | "action" | "actor" | "fromStatus" | "toStatus" | "fromPayment" | "toPayment" | "detail">;

/**
 * What a change produces. `order` omitted: the order itself is unchanged and
 * only the history (and `ops`) are written.
 */
export interface OrderChange {
  order?: OrderItem;
  history: HistoryInput[];
  ops?: TransactOperation[];
  /** Admin changes: stored in the audit log in the same transaction. */
  audit?: { actorEmail: string; action: string; summary: string };
  afterCommit?: () => void;
}

/** A change refused by a business rule (shown to the admin or customer). */
export class OrderRuleError extends Error {
  constructor(
    public readonly status: 400 | 404 | 409,
    public readonly code: string,
    message: string,
    public readonly details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = "OrderRuleError";
  }
}

const MAX_RETRIES = 4;
const clip = (s: string | undefined, max = 300) => (s ? s.slice(0, max) : undefined);
const rupees = (paise: number) => `₹${(paise / 100).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
/** Today's date in India (YYYY-MM-DD). */
const todayInIndia = (now: Date) => new Date(now.getTime() + 5.5 * 3600 * 1000).toISOString().slice(0, 10);

function fieldErrors(error: { issues: { path: PropertyKey[]; message: string }[] }): Record<string, string> {
  const out: Record<string, string> = {};
  for (const i of error.issues) {
    const path = i.path.map(String).join(".");
    if (!(path in out)) out[path] = i.message;
  }
  return out;
}

export class OrdersService {
  private readonly audit: AuditService;

  constructor(
    private readonly repo: Repository,
    private readonly hooks: { onStockChanged?: (productIds: string[]) => void } = {},
  ) {
    this.audit = new AuditService(repo);
  }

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

  /* ------------------------------------------------------------------------ */
  /* Checkout                                                                 */
  /* ------------------------------------------------------------------------ */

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
    const initialStatus: OrderStatus = input.channel === "whatsapp" ? "WHATSAPP_ENQUIRY" : "PENDING_PAYMENT";
    const customerId = customerIdFor(input.customer.phone);
    const order = orderItemSchema.parse({
      ...keys.order(orderId),
      ...keys.orderGsi1(iso, orderId),
      ...keys.orderGsi2(initialStatus, iso, orderId),
      entityType: ENTITY.order,
      createdAt: iso,
      updatedAt: iso,
      version: 1,
      id: orderId,
      channel: input.channel,
      orderStatus: initialStatus,
      paymentStatus: "PENDING",
      customer: input.customer,
      customerId,
      items: input.cart.lines,
      subtotalPaise: input.cart.subtotalPaise,
      deliveryPaise: input.cart.deliveryPaise,
      totalPaise: input.cart.totalPaise,
      currency: CURRENCY,
      requestHash,
      accessHash: keyHash,
      stockAdjusted: false,
      statusTimes: { [initialStatus]: iso },
    });
    const ref = checkoutKeyItemSchema.parse({
      ...keys.checkoutKey(keyHash),
      entityType: ENTITY.checkoutKey,
      createdAt: iso,
      updatedAt: iso,
      version: 1,
      orderId,
    });
    const pointer = customerOrderItemSchema.parse({
      ...keys.customerOrder(customerId, iso, orderId),
      entityType: ENTITY.customerOrder,
      createdAt: iso,
      updatedAt: iso,
      version: 1,
      customerId,
      orderId,
      channel: input.channel,
    });
    const created = this.historyItem(orderId, iso, {
      source: "checkout",
      action: input.channel === "whatsapp" ? "whatsapp_order_created" : "order_created",
      toStatus: initialStatus,
      toPayment: "PENDING",
    });

    try {
      await this.repo.transactWrite([
        { type: "put", item: ref, schema: checkoutKeyItemSchema, condition: "not_exists" },
        { type: "put", item: order, schema: orderWriteSchema, condition: "not_exists" },
        { type: "put", item: pointer, schema: customerOrderItemSchema, condition: "not_exists" },
        { type: "put", item: created, schema: orderHistoryItemSchema, condition: "not_exists" },
      ]);
    } catch (e) {
      if (!(e instanceof ConflictError)) throw e;
      // A concurrent request with the same key won the race: use its order.
      const winner = await this.findByCheckoutKey(input.idempotencyKey);
      if (!winner) throw e;
      if (winner.requestHash !== requestHash) throw new IdempotencyMismatchError();
      return { order: winner, created: false };
    }
    // The customer summary is secondary: an order is never lost because of it
    // (the backfill rebuilds summaries from the order pointers).
    try {
      await this.touchCustomer(order);
    } catch (e) {
      console.warn(`[orders] customer summary not updated for ${orderId}:`, e instanceof Error ? e.name : "unknown error");
    }
    return { order, created: true };
  }

  /**
   * Stores the Razorpay order ID on our order (once) with its lookup item.
   * Returns the order as stored; if another request attached one first, that one wins.
   */
  async attachRazorpayOrder(orderId: string, razorpayOrderId: string): Promise<OrderItem> {
    return this.change(orderId, (order, now) => {
      if (order.razorpayOrderId) return null;
      const ref = paymentRefItemSchema.parse({
        ...keys.razorpayOrder(razorpayOrderId),
        entityType: ENTITY.paymentRef,
        createdAt: now,
        updatedAt: now,
        version: 1,
        orderId,
        razorpayOrderId,
      });
      return {
        order: { ...order, razorpayOrderId },
        history: [{ source: "checkout", action: "razorpay_order_created", detail: razorpayOrderId }],
        ops: [{ type: "put", item: ref, schema: paymentRefItemSchema, condition: "not_exists" }],
      };
    });
  }

  /**
   * Marks an online order paid (CONFIRMED / PAID) from a server-verified
   * captured payment and takes its stock in the same transaction. Idempotent:
   * an already paid order is returned unchanged (a different captured payment
   * is recorded for refund instead). A payment arriving for a cancelled order
   * is recorded and flagged for refund; the order stays cancelled.
   */
  async markPaid(orderId: string, payment: CapturedPaymentFacts, source: EventSource): Promise<MarkPaidResult> {
    let result: { outcome: "paid" | "already_paid" } | { outcome: "rejected"; reason: string } = { outcome: "already_paid" };
    const order = await this.change(orderId, async (order, now, attempt) => {
      if (order.channel !== "online" || !order.razorpayOrderId) {
        result = { outcome: "rejected", reason: "not_an_online_order" };
        return null;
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

      if (isPaidLike(order.paymentStatus)) {
        result = { outcome: "already_paid" };
        if (payment.id === order.razorpayPaymentId || mismatch || order.extraPaymentIds?.includes(payment.id)) return null;
        // A second captured payment for the same order: keep it visible for a refund.
        return {
          order: { ...order, extraPaymentIds: [...(order.extraPaymentIds ?? []), payment.id].slice(-10) },
          history: [{ source, action: "extra_payment_captured", detail: payment.id }],
        };
      }

      if (mismatch) {
        result = { outcome: "rejected", reason: mismatch };
        if (payment.status !== "captured") return null;
        return {
          order: { ...order, paymentMismatch: clip(`${payment.id}: ${mismatch}`) },
          history: [{ source, action: "payment_mismatch", detail: `${payment.id}: ${mismatch}` }],
        };
      }

      result = { outcome: "paid" };
      const paid: OrderItem = {
        ...order,
        paymentStatus: "PAID",
        razorpayPaymentId: payment.id,
        paymentMethod: clip(payment.method, 32),
        paidAt: now,
        lastPaymentError: undefined,
      };
      const detail = `${payment.id}${payment.method ? ` (${payment.method})` : ""}`;

      if (order.orderStatus === "CANCELLED") {
        return {
          order: { ...paid, paymentAttention: `Payment ${payment.id} was captured after the order was cancelled: refund it in the Razorpay Dashboard.` },
          history: [{ source, action: "payment_captured_after_cancellation", detail }],
        };
      }

      // Stock is taken in the same transaction. On the last attempt (variants
      // kept changing) the payment is recorded without it rather than lost.
      const lastAttempt = attempt === MAX_RETRIES - 1;
      const plan = order.stockAdjusted || lastAttempt ? null : await planStockDeduction(this.repo, order.items, now, { strict: false });
      const stockIssue = plan
        ? plan.problems.length
          ? clip(`Stock was short: ${plan.problems.join("; ")}`)
          : order.stockIssue
        : order.stockAdjusted
          ? order.stockIssue
          : "Paid, but stock could not be adjusted automatically (concurrent catalogue change). Adjust it manually.";
      return {
        order: {
          ...paid,
          orderStatus: "CONFIRMED",
          stockAdjusted: plan ? true : order.stockAdjusted,
          stockDeductions: plan ? plan.applied : order.stockDeductions,
          stockIssue,
        },
        history: [{ source, action: "payment_captured", detail }],
        ops: plan?.ops,
        afterCommit: () => {
          if (plan?.productIds.length) this.hooks.onStockChanged?.(plan.productIds);
        },
      };
    });
    return { ...result, order } as MarkPaidResult;
  }

  /** Records a failed payment attempt. Never changes a paid or closed order's status. */
  async markFailed(
    orderId: string,
    failure: { paymentId?: string; code?: string; description?: string; reason?: string },
    source: EventSource,
  ): Promise<OrderItem> {
    const detail = [failure.paymentId, failure.code, failure.reason, failure.description].filter(Boolean).join(" · ");
    return this.change(orderId, (order, now) => {
      const history: HistoryInput[] = [{ source, action: "payment_failed", detail }];
      const open = order.orderStatus === "PENDING_PAYMENT" || order.orderStatus === "PAYMENT_FAILED";
      if (order.channel !== "online" || !open || isPaidLike(order.paymentStatus)) return { history };
      return {
        order: {
          ...order,
          orderStatus: "PAYMENT_FAILED",
          paymentStatus: "FAILED",
          lastPaymentError: {
            code: clip(failure.code, 64),
            description: clip(failure.description),
            reason: clip(failure.reason, 120),
            at: now,
          },
        },
        history,
      };
    });
  }

  /** Notes an event in the order's history without changing the order (e.g. checkout window closed). */
  async addEvent(orderId: string, e: OrderEvent): Promise<OrderItem> {
    return this.change(orderId, () => ({ history: [{ source: e.source, action: e.type, detail: e.detail }] }));
  }

  /**
   * Applies a refund reported by a signed Razorpay webhook. Idempotent per
   * refund ID and status (a processed refund is never set back). Payment
   * status follows the processed refunds of the order's own payment:
   * PARTIALLY_REFUNDED, then REFUNDED. Refunds of extra (duplicate) payments
   * are recorded without changing the order's payment status.
   */
  async recordRefund(orderId: string, refund: RefundFacts, source: EventSource): Promise<OrderItem> {
    return this.change(orderId, (order, now) => {
      const known = order.refunds.find((r) => r.id === refund.id);
      if (known && (known.status === refund.status || known.status === "processed")) return null;
      if (order.channel !== "online" || !order.razorpayPaymentId) {
        return { history: [{ source, action: "refund_ignored", detail: `${refund.id}: not an online paid order` }] };
      }
      const extraPayment = refund.paymentId !== order.razorpayPaymentId;
      const record: RefundRecord = { id: refund.id, paymentId: refund.paymentId, amountPaise: refund.amountPaise, status: refund.status, extraPayment, at: now };
      const refunds = [...order.refunds.filter((r) => r.id !== refund.id), record].slice(-20);
      const refundedPaise = refunds.filter((r) => r.status === "processed" && !r.extraPayment).reduce((sum, r) => sum + r.amountPaise, 0);

      const attention: string[] = [];
      if (refund.currency !== order.currency) attention.push(`Refund ${refund.id} is in ${refund.currency}`);
      if (extraPayment && !order.extraPaymentIds?.includes(refund.paymentId)) attention.push(`Refund ${refund.id} is for an unknown payment ${refund.paymentId}`);
      if (refundedPaise > order.totalPaise) attention.push(`Refunds (${rupees(refundedPaise)}) exceed the order total (${rupees(order.totalPaise)})`);

      let paymentStatus = order.paymentStatus;
      if (!extraPayment && isPaidLike(order.paymentStatus)) {
        paymentStatus = refundedPaise >= order.totalPaise ? "REFUNDED" : refundedPaise > 0 ? "PARTIALLY_REFUNDED" : "PAID";
      }
      return {
        order: {
          ...order,
          refunds,
          refundedPaise,
          paymentStatus,
          ...(attention.length ? { paymentAttention: clip(attention.join("; ")) } : {}),
        },
        history: [{ source, action: `refund_${refund.status}`, detail: `${refund.id} · ${rupees(refund.amountPaise)}${extraPayment ? ` · extra payment ${refund.paymentId}` : ""}` }],
      };
    });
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

  /* ------------------------------------------------------------------------ */
  /* Admin                                                                     */
  /* ------------------------------------------------------------------------ */

  /**
   * Admin status change, checked against the lifecycle rules. Confirming a
   * WhatsApp order takes its stock (refused when stock is short); cancelling
   * an unshipped confirmed order gives its stock back once. `expectedVersion`
   * (the version the admin was looking at) turns a concurrent change into an
   * "order changed" error instead of acting on stale information.
   */
  async changeStatus(
    orderId: string,
    to: OrderStatus,
    actor: AdminActor,
    input: { note?: string; shipment?: ShipmentInput; expectedVersion?: number } = {},
  ): Promise<OrderItem> {
    const note = input.note?.replace(/\s+/g, " ").trim().slice(0, 300) || undefined;
    let shipment: OrderItem["shipment"];
    if (input.shipment) {
      const parsed = shipmentSchema.safeParse(input.shipment);
      if (!parsed.success) throw new OrderRuleError(400, "invalid_shipment", "Please check the courier details.", { fieldErrors: fieldErrors(parsed.error) });
      shipment = parsed.data;
    }
    if (to === "CANCELLED" && (!note || note.length < 3)) throw new OrderRuleError(400, "reason_required", "Enter the reason for cancelling.");

    return this.change(
      orderId,
      async (order, now) => {
        const problem = adminTransitionProblem(order, to, { withShipment: Boolean(shipment) });
        if (problem) throw new OrderRuleError(409, "transition_not_allowed", problem);
        const from = order.orderStatus;
        let next: OrderItem = { ...order, orderStatus: to, ...(shipment ? { shipment } : {}) };
        const ops: TransactOperation[] = [];
        const history: HistoryInput[] = [{ source: "admin", actor: actor.email, action: "status_changed", detail: note }];
        let changedProducts: string[] = [];

        if (to === "CONFIRMED") {
          // WhatsApp order: take its stock now, all or nothing.
          if (!order.stockAdjusted) {
            const plan = await planStockDeduction(this.repo, order.items, now, { strict: true });
            if (plan.problems.length) {
              throw new OrderRuleError(409, "insufficient_stock", `Not enough stock to confirm: ${plan.problems.join("; ")}.`, { shortages: plan.problems });
            }
            ops.push(...plan.ops);
            changedProducts = plan.productIds;
            next = { ...next, stockAdjusted: true, stockDeductions: plan.applied };
          }
        }

        if (to === "CANCELLED") {
          next = { ...next, cancellation: { reason: note!, at: now, by: actor.email } };
          if (UNSHIPPED_CONFIRMED.includes(from) && order.stockAdjusted && !order.stockRestored) {
            if (order.stockDeductions) {
              const plan = await planStockRestore(this.repo, order.stockDeductions, now);
              ops.push(...plan.ops);
              changedProducts = plan.productIds;
              next = { ...next, stockRestored: true, ...(plan.problems.length ? { stockIssue: clip(`Stock restore: ${plan.problems.join("; ")}`) } : {}) };
              history.push({ source: "system", action: "stock_restored", detail: plan.applied.map((a) => `${a.productId} +${a.quantity}`).join(", ") || "nothing to restore" });
            } else {
              next = { ...next, stockIssue: "Cancelled: this order predates stock records, so its stock was not restored automatically. Adjust it manually." };
            }
          }
          if (order.channel === "online" && isPaidLike(order.paymentStatus) && order.paymentStatus !== "REFUNDED") {
            next = { ...next, paymentAttention: "Cancelled after payment: issue the refund in the Razorpay Dashboard." };
          } else if (order.offlinePayment) {
            next = { ...next, paymentAttention: "Cancelled after an offline payment: return the money to the customer offline." };
          }
        }

        return {
          order: next,
          history,
          ops,
          audit: { actorEmail: actor.email, action: "order.status_change", summary: `${order.id}: ${ORDER_STATUS_LABEL[from]} → ${ORDER_STATUS_LABEL[to]}${note ? ` (${note})` : ""}` },
          afterCommit: () => {
            if (changedProducts.length) this.hooks.onStockChanged?.(changedProducts);
          },
        };
      },
      { expectedVersion: input.expectedVersion },
    );
  }

  /** Adds or corrects courier details (Packed onwards). */
  async updateShipment(orderId: string, shipmentInput: ShipmentInput, actor: AdminActor, expectedVersion?: number): Promise<OrderItem> {
    const parsed = shipmentSchema.safeParse(shipmentInput);
    if (!parsed.success) throw new OrderRuleError(400, "invalid_shipment", "Please check the courier details.", { fieldErrors: fieldErrors(parsed.error) });
    const shipment = parsed.data;
    return this.change(
      orderId,
      (order) => {
        if (!SHIPMENT_EDITABLE.includes(order.orderStatus)) {
          throw new OrderRuleError(409, "shipment_not_allowed", "Courier details can be added once the order is packed.");
        }
        const detail = `${shipment.courier} · ${shipment.trackingNumber}`;
        return {
          order: { ...order, shipment },
          history: [{ source: "admin", actor: actor.email, action: order.shipment ? "shipment_updated" : "shipment_added", detail }],
          audit: { actorEmail: actor.email, action: "order.shipment_update", summary: `${order.id}: ${detail}` },
        };
      },
      { expectedVersion },
    );
  }

  /**
   * WhatsApp orders only: records a payment received outside Razorpay (UPI or
   * cash) for the full order total, after the order is confirmed.
   */
  async recordOfflinePayment(orderId: string, input: OfflinePaymentInput, actor: AdminActor, expectedVersion?: number): Promise<OrderItem> {
    const parsed = offlinePaymentInputSchema.safeParse(input);
    if (!parsed.success) throw new OrderRuleError(400, "invalid_payment", "Please check the payment details.", { fieldErrors: fieldErrors(parsed.error) });
    const payment = parsed.data;
    return this.change(
      orderId,
      (order, now) => {
        if (order.channel !== "whatsapp") throw new OrderRuleError(409, "not_whatsapp_order", "Offline payments can only be recorded for WhatsApp orders.");
        if (!FULFILMENT_STATUSES.includes(order.orderStatus)) throw new OrderRuleError(409, "not_confirmed", "Confirm the order before recording its payment.");
        if (order.paymentStatus !== "PENDING" || order.offlinePayment) throw new OrderRuleError(409, "already_paid", "A payment is already recorded for this order.");
        if (payment.receivedOn > todayInIndia(new Date(now))) throw new OrderRuleError(400, "invalid_payment", "The payment date cannot be in the future.", { fieldErrors: { receivedOn: "The payment date cannot be in the future" } });
        const detail = `${payment.method}${payment.reference ? ` · ${payment.reference}` : ""} · ${rupees(order.totalPaise)} · received ${payment.receivedOn}`;
        return {
          order: {
            ...order,
            paymentStatus: "PAID",
            offlinePayment: { ...payment, amountPaise: order.totalPaise, recordedBy: actor.email, recordedAt: now },
          },
          history: [{ source: "admin", actor: actor.email, action: "offline_payment_recorded", detail }],
          audit: { actorEmail: actor.email, action: "order.offline_payment", summary: `${order.id}: ${detail}` },
        };
      },
      { expectedVersion },
    );
  }

  /* ------------------------------------------------------------------------ */
  /* Reads                                                                     */
  /* ------------------------------------------------------------------------ */

  /** Newest orders first (Admin → All orders), via GSI1; optionally only those created within [from, to] (ISO). */
  async listRecent(options: ListOptions = {}): Promise<{ items: OrderItem[]; cursor?: string }> {
    return this.repo.queryIndex("GSI1", "GSI1PK", "ORDERS", orderItemSchema, { sortKeyName: "GSI1SK", ...listQuery(options) });
  }

  /**
   * Orders with one status (Admin status tabs), via GSI2. Orders written
   * before this index existed appear once they are next updated or backfilled.
   */
  async listByStatus(status: OrderStatus, options: ListOptions = {}): Promise<{ items: OrderItem[]; cursor?: string }> {
    return this.repo.queryIndex("GSI2", "GSI2PK", `ORDER_STATUS#${status}`, orderItemSchema, { sortKeyName: "GSI2SK", ...listQuery(options) });
  }

  /** Number of orders per status (GSI2 counts; no items are read). */
  async countByStatus(): Promise<Record<OrderStatus, number>> {
    const counts = await Promise.all(ORDER_STATUSES.map((s) => this.repo.countIndex("GSI2", "GSI2PK", `ORDER_STATUS#${s}`)));
    return Object.fromEntries(ORDER_STATUSES.map((s, i) => [s, counts[i]])) as Record<OrderStatus, number>;
  }

  /** Number of orders in the order list (GSI1), including any not yet in the status index. */
  async countAll(): Promise<number> {
    return this.repo.countIndex("GSI1", "GSI1PK", "ORDERS");
  }

  /** The order's full activity history, oldest first (stored entries plus events embedded by the first release). */
  async history(orderId: string): Promise<OrderHistoryEntry[]> {
    const order = await this.get(orderId);
    if (!order) return [];
    const entries: OrderHistoryEntry[] = order.events.map((e) => ({ at: e.at, source: e.source, action: e.type, detail: e.detail }));
    let cursor: string | undefined;
    do {
      const page = await this.repo.query(keys.order(orderId).pk, orderHistoryItemSchema, { skPrefix: SK_PREFIX.orderEvent, limit: 100, cursor });
      for (const h of page.items) {
        entries.push({ at: h.at, source: h.source, action: h.action, actor: h.actor, fromStatus: h.fromStatus, toStatus: h.toStatus, fromPayment: h.fromPayment, toPayment: h.toPayment, detail: h.detail });
      }
      cursor = page.cursor;
    } while (cursor);
    return entries.sort((a, b) => a.at.localeCompare(b.at));
  }

  async getCustomer(customerId: string): Promise<CustomerProfileItem | null> {
    return this.repo.get(keys.customer(customerId), customerProfileItemSchema);
  }

  /** Customers, most recent order first (Admin → Customers), via GSI1. */
  async listCustomers(options: { limit?: number; cursor?: string } = {}): Promise<{ items: CustomerProfileItem[]; cursor?: string }> {
    return this.repo.queryIndex("GSI1", "GSI1PK", "CUSTOMERS", customerProfileItemSchema, {
      sortKeyName: "GSI1SK",
      sortKeyPrefix: "LAST_ORDER#",
      limit: options.limit ?? 25,
      cursor: options.cursor,
      scanIndexForward: false,
    });
  }

  /** A customer's order IDs, newest first. */
  async listCustomerOrderIds(customerId: string, options: { limit?: number; cursor?: string } = {}): Promise<{ orderIds: string[]; cursor?: string }> {
    const page = await this.repo.query(keys.customerPartition(customerId), customerOrderItemSchema, {
      skPrefix: SK_PREFIX.customerOrder,
      limit: options.limit ?? 25,
      cursor: options.cursor,
      newestFirst: true,
    });
    return { orderIds: page.items.map((p) => p.orderId), cursor: page.cursor };
  }

  /* ------------------------------------------------------------------------ */
  /* Internals                                                                 */
  /* ------------------------------------------------------------------------ */

  /** A history item for this order (key unique per entry). */
  historyItem(orderId: string, at: string, h: HistoryInput): OrderHistoryItem {
    return orderHistoryItemSchema.parse({
      ...keys.orderEvent(orderId, at, randomUUID().replace(/-/g, "")),
      entityType: ENTITY.orderEvent,
      createdAt: at,
      updatedAt: at,
      version: 1,
      orderId,
      at,
      source: h.source,
      action: h.action.slice(0, 64),
      ...(h.actor ? { actor: h.actor } : {}),
      ...(h.fromStatus ? { fromStatus: h.fromStatus } : {}),
      ...(h.toStatus ? { toStatus: h.toStatus } : {}),
      ...(h.fromPayment ? { fromPayment: h.fromPayment } : {}),
      ...(h.toPayment ? { toPayment: h.toPayment } : {}),
      ...(h.detail ? { detail: h.detail.slice(0, 300) } : {}),
    });
  }

  /**
   * The one way an order changes. `fn` gets the current order and returns the
   * change (or null for none, or throws OrderRuleError). The order, its
   * history entries (status and payment transitions filled in automatically),
   * extra operations and the audit entry are written in one transaction;
   * on a conflict the whole thing is re-read and retried. With
   * `expectedVersion`, a stale view is an error instead of a retry.
   */
  async change(
    orderId: string,
    fn: (order: OrderItem, nowIso: string, attempt: number) => OrderChange | null | Promise<OrderChange | null>,
    options: { expectedVersion?: number } = {},
  ): Promise<OrderItem> {
    for (let attempt = 0; attempt < MAX_RETRIES; attempt++) {
      const order = await this.mustGet(orderId);
      if (options.expectedVersion !== undefined && order.version !== options.expectedVersion) throw staleOrder();
      const now = new Date().toISOString();
      const c = await fn(order, now, attempt);
      if (!c) return order;

      const ops: TransactOperation[] = [];
      let next = order;
      const history = c.history.map((h) => ({ ...h }));
      if (c.order) {
        const statusChanged = c.order.orderStatus !== order.orderStatus;
        const paymentChanged = c.order.paymentStatus !== order.paymentStatus;
        next = orderItemSchema.parse({
          ...c.order,
          ...keys.orderGsi2(c.order.orderStatus, order.createdAt, order.id),
          statusTimes: statusChanged && !c.order.statusTimes[c.order.orderStatus] ? { ...c.order.statusTimes, [c.order.orderStatus]: now } : c.order.statusTimes,
          version: order.version + 1,
          updatedAt: now,
        });
        if (history.length === 0 && (statusChanged || paymentChanged)) history.push({ source: "system", action: "updated" });
        if (history[0] && statusChanged) Object.assign(history[0], { fromStatus: order.orderStatus, toStatus: next.orderStatus });
        if (history[0] && paymentChanged) Object.assign(history[0], { fromPayment: order.paymentStatus, toPayment: next.paymentStatus });
        ops.push({ type: "put", item: next, schema: orderWriteSchema, condition: "exists_version", expectedVersion: order.version });
      }
      for (const h of history) ops.push({ type: "put", item: this.historyItem(orderId, now, h), schema: orderHistoryItemSchema, condition: "not_exists" });
      ops.push(...(c.ops ?? []));
      if (c.audit) {
        const entry = this.audit.buildEntry({ ...c.audit, targetType: "order", targetId: order.id });
        ops.push({ type: "put", item: entry, schema: auditEntrySchema, condition: "not_exists" });
      }

      try {
        await this.repo.transactWrite(ops);
      } catch (e) {
        if (!(e instanceof ConflictError)) throw e;
        if (options.expectedVersion !== undefined) {
          const fresh = await this.get(orderId);
          if (fresh && fresh.version !== options.expectedVersion) throw staleOrder();
        }
        continue;
      }
      c.afterCommit?.();
      return next;
    }
    throw new ConflictError("Order was changed concurrently");
  }

  /**
   * Updates the customer summary for a new order (count, latest name/email,
   * first and last order). Called once per created order.
   */
  private async touchCustomer(order: OrderItem): Promise<void> {
    for (let attempt = 0; attempt < MAX_RETRIES; attempt++) {
      const now = new Date().toISOString();
      const existing = await this.getCustomer(order.customerId);
      const latest = !existing || order.createdAt >= existing.lastOrderAt;
      const lastOrderAt = latest ? order.createdAt : existing!.lastOrderAt;
      const profile = customerProfileItemSchema.parse({
        ...keys.customer(order.customerId),
        ...keys.customerGsi1(lastOrderAt, order.customerId),
        entityType: ENTITY.customer,
        createdAt: existing?.createdAt ?? now,
        updatedAt: now,
        version: (existing?.version ?? 0) + 1,
        id: order.customerId,
        phone: order.customer.phone,
        name: latest ? order.customer.name : existing!.name,
        email: latest ? order.customer.email : existing!.email,
        firstOrderAt: existing && existing.firstOrderAt < order.createdAt ? existing.firstOrderAt : order.createdAt,
        lastOrderAt,
        lastOrderId: latest ? order.id : existing!.lastOrderId,
        orderCount: (existing?.orderCount ?? 0) + 1,
      });
      try {
        await this.repo.transactWrite([
          existing
            ? { type: "put", item: profile, schema: customerProfileItemSchema, condition: "exists_version", expectedVersion: existing.version }
            : { type: "put", item: profile, schema: customerProfileItemSchema, condition: "not_exists" },
        ]);
        return;
      } catch (e) {
        if (!(e instanceof ConflictError)) throw e;
      }
    }
    throw new ConflictError("Customer summary changed concurrently");
  }

  private async mustGet(orderId: string): Promise<OrderItem> {
    const order = await this.get(orderId);
    if (!order) throw new OrderNotFoundError();
    return order;
  }
}

export interface ListOptions {
  limit?: number;
  cursor?: string;
  oldestFirst?: boolean;
  /** Created between these ISO times (inclusive). */
  createdBetween?: readonly [string | undefined, string | undefined];
}

function listQuery(options: ListOptions) {
  const [from, to] = options.createdBetween ?? [undefined, undefined];
  const range = from || to ? { sortKeyBetween: [`CREATED#${from ?? ""}`, `CREATED#${to ?? "￿"}#￿`] as const } : { sortKeyPrefix: "CREATED#" };
  return { ...range, limit: options.limit ?? 25, cursor: options.cursor, scanIndexForward: Boolean(options.oldestFirst) };
}

const staleOrder = () => new OrderRuleError(409, "order_changed", "This order was updated by someone else. Reload it and try again.");

export class OrderNotFoundError extends Error {}
export class IdempotencyMismatchError extends Error {
  constructor() {
    super("This checkout key was already used for a different order");
  }
}
