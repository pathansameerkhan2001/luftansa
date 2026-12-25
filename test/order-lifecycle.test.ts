/**
 * Order management Phase A: data model and lifecycle.
 * DynamoDB is the shared in-memory fake; Razorpay is an in-memory fake.
 * Covers: legacy (first checkout release) orders, admin status rules and
 * history, WhatsApp confirmation and offline payment, stock taken and
 * restored exactly once, refunds from signed webhooks, customers, returns,
 * and the backfill (dry run and apply).
 */
import assert from "node:assert/strict";
import { AuditService } from "../src/lib/db/audit";
import { keys } from "../src/lib/db/keys";
import { createProduct, getProductWithVariants } from "../src/lib/db/products-service";
import { Repository } from "../src/lib/db/repository";
import { auditEntrySchema, productVariantItemSchema } from "../src/lib/db/schemas";
import { backfillOrders } from "../src/lib/orders/backfill";
import { handleRazorpayWebhook, startOnlineCheckout, verifyCheckoutPayment, type CheckoutDeps } from "../src/lib/orders/checkout";
import { createLegacyWhatsAppOrder } from "./helpers/legacy-whatsapp-order";
import { ADMIN_TRANSITIONS, adminTransitionProblem, allowedAdminTransitions, orderTimeline } from "../src/lib/orders/lifecycle";
import { OrderRuleError, OrdersService } from "../src/lib/orders/orders-service";
import { customerReturnProblem, ReturnsService } from "../src/lib/orders/returns-service";
import { normalizeStoredOrder, orderItemSchema, ORDER_STATUSES, type OrderItem } from "../src/lib/orders/schemas";
import type { RazorpayApi, RazorpayPayment } from "../src/lib/payments/razorpay-client";
import { paymentSignature, webhookSignature } from "../src/lib/payments/razorpay-signature";
import { firstReleaseAllowsPayment, firstReleaseOrderSchema, firstReleaseTreatsAsPaid } from "./fixtures/first-release-order-schema";
import { InMemoryDynamoClient } from "./helpers/in-memory-dynamo";

// Test-only values (not real credentials).
const KEY_SECRET = "test_key_secret_for_unit_tests_only";
const WEBHOOK_SECRET = "test_webhook_secret_for_unit_tests";
const TABLE = "luftansa-lifecycle-test";
const ADMIN = { email: "admin@luftansa.com" };
const CUSTOMER = {
  name: "Asha Rao",
  phone: "98765 43210",
  email: "asha@example.com",
  addressLine1: "12 MG Road, Flat 3B",
  city: "Kadapa",
  state: "Andhra Pradesh",
  pincode: "516001",
};
const SHIPMENT = { courier: "Blue Dart", trackingNumber: "BD123456789IN", trackingUrl: "https://www.bluedart.com/track?n=BD123456789IN", dispatchDate: "2026-12-05", estimatedDeliveryDate: "2026-12-09" };

class FakeRazorpay implements RazorpayApi {
  orders = new Map<string, { id: string; amount: number; currency: string }>();
  payments = new Map<string, RazorpayPayment>();
  calls: string[] = [];
  private n = 0;
  async createOrder(input: { amount: number; currency: string }) {
    const id = `order_LIFE${String(++this.n).padStart(8, "0")}`;
    const order = { id, amount: input.amount, currency: input.currency, status: "created" };
    this.orders.set(id, order);
    return order;
  }
  async fetchPayment(id: string) {
    return { ...this.payments.get(id)! };
  }
  async capturePayment(id: string, amount: number) {
    this.calls.push(`capture:${id}:${amount}`);
    const p = this.payments.get(id)!;
    p.status = "captured";
    return { ...p };
  }
  pay(orderId: string, opts: { status?: string } = {}) {
    const order = this.orders.get(orderId)!;
    const id = `pay_LIFE${String(++this.n).padStart(8, "0")}`;
    this.payments.set(id, { id, order_id: orderId, amount: order.amount, currency: "INR", status: opts.status ?? "captured", method: "upi" });
    return { razorpay_order_id: orderId, razorpay_payment_id: id, razorpay_signature: paymentSignature(orderId, id, KEY_SECRET) };
  }
}

async function setup() {
  const client = new InMemoryDynamoClient();
  const repo = new Repository(client as never, TABLE);
  const audit = new AuditService(repo);
  await createProduct(repo, audit, ADMIN.email, {
    id: "black-velvet",
    name: "Black Velvet",
    status: "ACTIVE",
    variants: [
      { id: "30ml", capacity: 30, unit: "ml", priceInr: 400, stockQuantity: 5 },
      { id: "50ml", capacity: 50, unit: "ml", priceInr: 630 },
    ],
  });
  const fake = new FakeRazorpay();
  const orders = new OrdersService(repo);
  const deps: CheckoutDeps = {
    repo,
    orders,
    loadProduct: (id) => getProductWithVariants(repo, id),
    razorpay: { config: { keyId: "rzp_test_LIFECYCLE0001", keySecret: KEY_SECRET, webhookSecret: WEBHOOK_SECRET, mode: "test" }, api: fake },
  };
  const stockOf = async (variantId: string) => (await repo.get({ pk: keys.product("black-velvet").pk, sk: `VARIANT#${variantId}` }, productVariantItemSchema))?.stockQuantity;
  return { client, repo, audit, fake, orders, deps, stockOf, returns: new ReturnsService(repo, orders) };
}

let seq = 0;
const newKey = () => `life-key-${Date.now().toString(36)}-${(++seq).toString().padStart(6, "0")}`;
const newIp = () => `198.51.100.${++seq % 250}`;

async function paidOnlineOrder(ctx: Awaited<ReturnType<typeof setup>>, quantity = 2, variantId = "30ml"): Promise<{ order: OrderItem; key: string }> {
  const key = newKey();
  const s = await startOnlineCheckout(ctx.deps, { idempotencyKey: key, customer: CUSTOMER, items: [{ productId: "black-velvet", variantId, quantity }] }, newIp());
  if (s.status !== "pending") throw new Error("unreachable");
  const p = ctx.fake.pay(s.razorpayOrderId);
  assert.equal((await verifyCheckoutPayment(ctx.deps, { orderId: s.orderId, idempotencyKey: key, ...p })).status, "paid");
  return { order: (await ctx.orders.get(s.orderId))!, key };
}

async function whatsappOrder(ctx: Awaited<ReturnType<typeof setup>>, quantity = 2): Promise<OrderItem> {
  const r = await createLegacyWhatsAppOrder(ctx.deps, { idempotencyKey: newKey(), customer: CUSTOMER, items: [{ productId: "black-velvet", variantId: "30ml", quantity }] }, newIp());
  return (await ctx.orders.get(r.orderId))!;
}

async function rejectsRule(p: Promise<unknown>, code: string, status?: number) {
  await assert.rejects(p, (e: unknown) => {
    assert.ok(e instanceof OrderRuleError, `expected OrderRuleError(${code}), got ${String(e)}`);
    assert.equal(e.code, code);
    if (status) assert.equal(e.status, status);
    return true;
  });
}

const signed = async (deps: CheckoutDeps, body: object, eventId: string) => {
  const raw = JSON.stringify(body);
  return handleRazorpayWebhook(deps, raw, webhookSignature(raw, WEBHOOK_SECRET), eventId);
};
const refundEvent = (event: string, refund: { id: string; payment_id: string; amount: number; status: string }, payment: RazorpayPayment) => ({
  event,
  payload: { refund: { entity: { entity: "refund", currency: "INR", ...refund } }, payment: { entity: payment } },
});

/** An order exactly as the first checkout release (production today) stored it. */
function legacyOrder(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  const createdAt = "2026-12-01T10:00:00.000Z";
  const id = "LF20261201-LEGACY0001";
  return {
    pk: `ORDER#${id}`,
    sk: "META",
    entityType: "ORDER",
    createdAt,
    updatedAt: "2026-12-01T10:02:00.000Z",
    version: 3,
    id,
    channel: "online",
    orderStatus: "PAID",
    paymentStatus: "CAPTURED",
    customer: { name: "Ravi Kumar", phone: "9123456780", email: "ravi@example.com", addressLine1: "4 Temple Street", addressLine2: "", city: "Tirupati", state: "Andhra Pradesh", pincode: "517501" },
    items: [{ productId: "black-velvet", variantId: "30ml", variantSk: "VARIANT#30ml", productName: "Black Velvet", fragrance: "Black Velvet", productType: "Perfume", sizeLabel: "30 ml", unitPricePaise: 40000, quantity: 1, lineTotalPaise: 40000 }],
    subtotalPaise: 40000,
    deliveryPaise: 0,
    totalPaise: 40000,
    currency: "INR",
    requestHash: "a".repeat(64),
    accessHash: "b".repeat(64),
    razorpayOrderId: "order_LEGACY000001",
    razorpayPaymentId: "pay_LEGACY000001",
    paymentMethod: "upi",
    paidAt: "2026-12-01T10:02:00.000Z",
    stockAdjusted: true,
    events: [
      { at: createdAt, source: "checkout", type: "order_created" },
      { at: "2026-12-01T10:02:00.000Z", source: "verify", type: "payment_captured", detail: "pay_LEGACY000001 (upi)" },
    ],
    GSI1PK: "ORDERS",
    GSI1SK: `CREATED#${createdAt}#${id}`,
    ...overrides,
  };
}

console.log("--- Order lifecycle tests (Phase A) ---");

console.log("1. Orders from the first release: read as the new model, unchanged in storage...");
{
  const { client, orders } = await setup();
  const raw = legacyOrder();
  client.seed(TABLE, raw);
  client.seed(TABLE, legacyOrder({ id: "LF20261201-LEGACY0002", pk: "ORDER#LF20261201-LEGACY0002", GSI1SK: "CREATED#2026-12-01T11:00:00.000Z#LF20261201-LEGACY0002", createdAt: "2026-12-01T11:00:00.000Z", orderStatus: "PENDING", paymentStatus: "CREATED", razorpayPaymentId: undefined, paidAt: undefined, stockAdjusted: false }));
  client.seed(TABLE, legacyOrder({ id: "LF20261201-LEGACY0003", pk: "ORDER#LF20261201-LEGACY0003", GSI1SK: "CREATED#2026-12-01T12:00:00.000Z#LF20261201-LEGACY0003", createdAt: "2026-12-01T12:00:00.000Z", channel: "whatsapp", orderStatus: "WHATSAPP_ENQUIRY", paymentStatus: "NOT_APPLICABLE", razorpayOrderId: undefined, razorpayPaymentId: undefined, paidAt: undefined, stockAdjusted: false }));

  const paid = (await orders.get("LF20261201-LEGACY0001"))!;
  assert.equal(paid.orderStatus, "CONFIRMED", "PAID → CONFIRMED");
  assert.equal(paid.paymentStatus, "PAID", "CAPTURED → PAID");
  assert.equal(paid.customerId, "IN9123456780");
  assert.equal(paid.GSI2PK, "ORDER_STATUS#CONFIRMED");
  assert.deepEqual(paid.statusTimes, { PENDING_PAYMENT: raw.createdAt, CONFIRMED: raw.paidAt }, "times only from stored facts");
  assert.deepEqual(paid.refunds, []);
  assert.equal(paid.refundedPaise, 0);
  const pending = (await orders.get("LF20261201-LEGACY0002"))!;
  assert.equal(pending.orderStatus, "PENDING_PAYMENT", "PENDING → PENDING_PAYMENT");
  assert.equal(pending.paymentStatus, "PENDING", "CREATED → PENDING");
  const wa = (await orders.get("LF20261201-LEGACY0003"))!;
  assert.equal(wa.orderStatus, "WHATSAPP_ENQUIRY");
  assert.equal(wa.paymentStatus, "PENDING", "NOT_APPLICABLE → PENDING (never paid)");
  assert.deepEqual(wa.statusTimes, { WHATSAPP_ENQUIRY: "2026-12-01T12:00:00.000Z" });
  // Reading never writes.
  assert.equal(client.dump(TABLE).find((i) => i.pk === raw.pk)!.orderStatus, "PAID");
  // Old embedded events are part of the history.
  const history = await orders.history(paid.id);
  assert.deepEqual(history.map((h) => h.action), ["order_created", "payment_captured"]);
  // normalizeStoredOrder is idempotent.
  const once = normalizeStoredOrder(raw);
  assert.deepEqual(normalizeStoredOrder(once), once);
  // The old item, re-validated through the schema the repository uses for writes, gets the new values.
  assert.equal(orderItemSchema.parse(raw).orderStatus, "CONFIRMED");

  // Legacy paid order: fulfilment continues; the first write stores the new model.
  const processing = await orders.changeStatus(paid.id, "PROCESSING", ADMIN);
  const stored = client.dump(TABLE).find((i) => i.pk === raw.pk)!;
  assert.equal(stored.lifecycleStatus, "PROCESSING");
  assert.equal(stored.lifecyclePayment, "PAID");
  assert.equal(stored.orderStatus, "PROCESSING", "first-release value kept for rollback");
  assert.equal(stored.paymentStatus, "CAPTURED", "first-release value kept for rollback");
  assert.equal(stored.GSI2PK, "ORDER_STATUS#PROCESSING");
  assert.equal(stored.customerId, "IN9123456780");
  assert.equal(processing.version, 4);
  // Cancelling it cannot restore stock automatically (no deduction record): flagged, stock untouched.
  const cancelled = await orders.changeStatus(paid.id, "CANCELLED", ADMIN, { note: "Customer asked to cancel" });
  assert.match(cancelled.stockIssue ?? "", /predates stock records/);
  assert.equal(cancelled.stockRestored, false);
  assert.match(cancelled.paymentAttention ?? "", /Razorpay Dashboard/);
  console.log("   ✓ legacy statuses translated on read (PAID→CONFIRMED, CAPTURED→PAID, PENDING→PENDING_PAYMENT, CREATED/NOT_APPLICABLE→PENDING); stored on next write; legacy stock never guessed");
}

console.log("2. Lifecycle rules (pure)...");
{
  const base = orderItemSchema.parse(legacyOrder()) as OrderItem; // CONFIRMED, PAID, online
  for (const s of ORDER_STATUSES) assert.ok(ADMIN_TRANSITIONS[s], `rules for ${s}`);
  assert.deepEqual(ADMIN_TRANSITIONS.DELIVERED, []);
  assert.deepEqual(ADMIN_TRANSITIONS.CANCELLED, []);
  assert.deepEqual(allowedAdminTransitions(base), ["PROCESSING", "CANCELLED"]);
  assert.match(adminTransitionProblem(base, "SHIPPED") ?? "", /cannot be changed/, "no skipping Processing and Packed");
  assert.match(adminTransitionProblem(base, "CONFIRMED") ?? "", /already/);
  const unpaid: OrderItem = { ...base, orderStatus: "PENDING_PAYMENT", paymentStatus: "PENDING" };
  assert.deepEqual(allowedAdminTransitions(unpaid), ["CANCELLED"], "an unpaid online order can only be cancelled");
  assert.ok(adminTransitionProblem(unpaid, "CONFIRMED"), "admins cannot confirm (mark paid) an online order");
  assert.ok(adminTransitionProblem({ ...unpaid, orderStatus: "PAYMENT_FAILED", paymentStatus: "FAILED" }, "PROCESSING"));
  const refunded: OrderItem = { ...base, paymentStatus: "REFUNDED" };
  assert.match(adminTransitionProblem(refunded, "PROCESSING") ?? "", /fully refunded/);
  const packed: OrderItem = { ...base, orderStatus: "PACKED" };
  assert.match(adminTransitionProblem(packed, "SHIPPED") ?? "", /courier details/);
  assert.equal(adminTransitionProblem(packed, "SHIPPED", { withShipment: true }), null);
  assert.deepEqual(allowedAdminTransitions(packed), ["SHIPPED", "CANCELLED"]);
  const shipped: OrderItem = { ...base, orderStatus: "SHIPPED" };
  assert.ok(adminTransitionProblem(shipped, "CANCELLED"), "shipped orders are not cancelled (returns instead)");

  // Timeline: real times only; skipped steps have no time; cancelled shows how far it got.
  const t1 = orderTimeline({ ...base, statusTimes: { CONFIRMED: "2026-12-01T10:02:00.000Z" } });
  assert.deepEqual(t1.steps.map((s) => s.state), ["done", "current", "upcoming", "upcoming", "upcoming", "upcoming", "upcoming"]);
  assert.equal(t1.steps[0].at, base.createdAt);
  assert.equal(t1.steps[2].at, undefined);
  const t2 = orderTimeline({ ...base, orderStatus: "DELIVERED", statusTimes: { CONFIRMED: "2026-12-01T10:02:00.000Z", SHIPPED: "2026-12-02T10:00:00.000Z", DELIVERED: "2026-12-04T10:00:00.000Z" } });
  assert.ok(t2.steps.every((s) => s.state === "done"));
  assert.equal(t2.steps.find((s) => s.key === "PACKED")!.at, undefined, "a skipped step gets no invented time");
  const t3 = orderTimeline({ ...base, orderStatus: "CANCELLED", statusTimes: { CONFIRMED: "2026-12-01T10:02:00.000Z", PROCESSING: "2026-12-01T12:00:00.000Z", CANCELLED: "2026-12-01T13:00:00.000Z" } });
  assert.equal(t3.closed, "CANCELLED");
  assert.equal(t3.steps.find((s) => s.key === "PROCESSING")!.state, "current");
  const t4 = orderTimeline({ ...base, orderStatus: "PENDING_PAYMENT", statusTimes: {} });
  assert.equal(t4.steps[0].state, "current");
  console.log("   ✓ allowed changes only; no skipping; unpaid/refunded online orders cannot progress; courier details required; honest timeline");
}

console.log("3. Online order: verified payment confirms it, admin fulfils it with full history and audit...");
{
  const ctx = await setup();
  const { order } = await paidOnlineOrder(ctx);
  assert.equal(order.orderStatus, "CONFIRMED");
  assert.equal(order.paymentStatus, "PAID");
  assert.ok(order.statusTimes.CONFIRMED && order.statusTimes.PENDING_PAYMENT);
  assert.deepEqual(order.stockDeductions, [{ productId: "black-velvet", variantSk: "VARIANT#30ml", quantity: 2 }]);
  assert.equal(await ctx.stockOf("30ml"), 3);

  let o = await ctx.orders.changeStatus(order.id, "PROCESSING", ADMIN, { note: "Picking items" });
  await rejectsRule(ctx.orders.changeStatus(order.id, "SHIPPED", ADMIN, { shipment: SHIPMENT }), "transition_not_allowed", 409);
  o = await ctx.orders.changeStatus(order.id, "PACKED", ADMIN);
  await rejectsRule(ctx.orders.changeStatus(order.id, "SHIPPED", ADMIN), "transition_not_allowed");
  await rejectsRule(ctx.orders.changeStatus(order.id, "SHIPPED", ADMIN, { shipment: { ...SHIPMENT, trackingUrl: "http://insecure.example" } }), "invalid_shipment", 400);
  await rejectsRule(ctx.orders.changeStatus(order.id, "SHIPPED", ADMIN, { shipment: { ...SHIPMENT, estimatedDeliveryDate: "2026-12-01" } }), "invalid_shipment", 400);
  // A stale view (someone changed the order meanwhile) is refused, not applied.
  await rejectsRule(ctx.orders.changeStatus(order.id, "SHIPPED", ADMIN, { shipment: SHIPMENT, expectedVersion: o.version - 1 }), "order_changed", 409);
  o = await ctx.orders.changeStatus(order.id, "SHIPPED", ADMIN, { shipment: SHIPMENT, expectedVersion: o.version });
  assert.deepEqual(o.shipment, SHIPMENT);
  o = await ctx.orders.updateShipment(order.id, { ...SHIPMENT, trackingNumber: "BD999999999IN" }, ADMIN);
  assert.equal(o.shipment?.trackingNumber, "BD999999999IN");
  o = await ctx.orders.changeStatus(order.id, "OUT_FOR_DELIVERY", ADMIN);
  o = await ctx.orders.changeStatus(order.id, "DELIVERED", ADMIN);
  assert.equal(o.paymentStatus, "PAID", "fulfilment never changes payment status");
  await rejectsRule(ctx.orders.changeStatus(order.id, "CANCELLED", ADMIN, { note: "too late" }), "transition_not_allowed");
  for (const s of ["PROCESSING", "PACKED", "SHIPPED", "OUT_FOR_DELIVERY", "DELIVERED"] as const) assert.ok(o.statusTimes[s], `time recorded for ${s}`);

  const history = await ctx.orders.history(order.id);
  const changes = history.filter((h) => h.action === "status_changed");
  assert.deepEqual(changes.map((h) => `${h.fromStatus}>${h.toStatus}`), ["CONFIRMED>PROCESSING", "PROCESSING>PACKED", "PACKED>SHIPPED", "SHIPPED>OUT_FOR_DELIVERY", "OUT_FOR_DELIVERY>DELIVERED"]);
  assert.ok(changes.every((h) => h.actor === ADMIN.email && h.source === "admin"), "who made each change");
  assert.equal(changes[0].detail, "Picking items");
  const paidEntry = history.find((h) => h.action === "payment_captured")!;
  assert.deepEqual([paidEntry.fromStatus, paidEntry.toStatus, paidEntry.fromPayment, paidEntry.toPayment], ["PENDING_PAYMENT", "CONFIRMED", "PENDING", "PAID"]);
  assert.ok(history.some((h) => h.action === "shipment_updated"));
  assert.deepEqual(history.map((h) => h.at), [...history.map((h) => h.at)].sort(), "oldest first");
  const audits = ctx.client.dump(TABLE).filter((i) => i.entityType === "AUDIT").map((i) => auditEntrySchema.parse(i)).filter((a) => a.targetId === order.id);
  assert.equal(audits.filter((a) => a.action === "order.status_change").length, 5);
  assert.ok(audits.some((a) => a.action === "order.shipment_update"));
  assert.ok(audits.every((a) => a.actorEmail === ADMIN.email && !JSON.stringify(a).includes(CUSTOMER.email)), "audit holds no customer details");

  // Status lists (GSI2) follow every change.
  assert.deepEqual((await ctx.orders.listByStatus("DELIVERED")).items.map((i) => i.id), [order.id]);
  assert.equal((await ctx.orders.listByStatus("CONFIRMED")).items.length, 0);
  // Concurrent admins: one change wins, the other is re-checked against the new status.
  const { order: second } = await paidOnlineOrder(ctx, 1);
  const results = await Promise.allSettled([ctx.orders.changeStatus(second.id, "PROCESSING", ADMIN), ctx.orders.changeStatus(second.id, "PROCESSING", { email: "other@luftansa.com" })]);
  assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
  assert.equal((await ctx.orders.history(second.id)).filter((h) => h.action === "status_changed").length, 1, "no duplicate history");
  console.log("   ✓ CONFIRMED by payment; PROCESSING→PACKED→SHIPPED (courier)→OUT_FOR_DELIVERY→DELIVERED; history with actor, from/to; audit in the same write; stale/concurrent changes safe");
}

console.log("4. WhatsApp order: admin confirms (stock taken), offline payment recorded separately...");
{
  const ctx = await setup();
  // Enquiries are priced against the stock when placed (5 here); confirmation takes it later.
  const wa = await whatsappOrder(ctx, 2);
  const big = await whatsappOrder(ctx, 4);
  const a = await whatsappOrder(ctx, 2);
  const b = await whatsappOrder(ctx, 2);
  assert.equal(wa.orderStatus, "WHATSAPP_ENQUIRY");
  assert.equal(await ctx.stockOf("30ml"), 5, "no stock taken for an enquiry");
  await rejectsRule(ctx.orders.recordOfflinePayment(wa.id, { method: "UPI", receivedOn: "2026-12-05" }, ADMIN), "not_confirmed");
  await rejectsRule(ctx.orders.changeStatus(wa.id, "PROCESSING", ADMIN), "transition_not_allowed");

  const confirmed = await ctx.orders.changeStatus(wa.id, "CONFIRMED", ADMIN, { note: "Confirmed on WhatsApp" });
  assert.equal(confirmed.paymentStatus, "PENDING", "confirming does not mark it paid");
  assert.equal(await ctx.stockOf("30ml"), 3);
  assert.deepEqual(confirmed.stockDeductions, [{ productId: "black-velvet", variantSk: "VARIANT#30ml", quantity: 2 }]);
  // Fulfilment may continue before payment (e.g. cash on delivery).
  await ctx.orders.changeStatus(wa.id, "PROCESSING", ADMIN);

  // Not enough stock left (3) for 4: refused, nothing changes.
  await rejectsRule(ctx.orders.changeStatus(big.id, "CONFIRMED", ADMIN), "insufficient_stock", 409);
  assert.equal((await ctx.orders.get(big.id))!.orderStatus, "WHATSAPP_ENQUIRY");
  assert.equal(await ctx.stockOf("30ml"), 3);
  // Two confirmations racing for the last units: exactly one wins (no overselling).
  const race = await Promise.allSettled([ctx.orders.changeStatus(a.id, "CONFIRMED", ADMIN), ctx.orders.changeStatus(b.id, "CONFIRMED", ADMIN)]);
  assert.equal(race.filter((r) => r.status === "fulfilled").length, 1, "only one fits in the stock of 3");
  assert.equal(await ctx.stockOf("30ml"), 1);

  // Offline payment.
  await rejectsRule(ctx.orders.recordOfflinePayment(wa.id, { method: "UPI", receivedOn: "2999-01-01" }, ADMIN), "invalid_payment", 400);
  await rejectsRule(ctx.orders.recordOfflinePayment(wa.id, { method: "CHEQUE" as never, receivedOn: "2026-12-05" }, ADMIN), "invalid_payment", 400);
  const paid = await ctx.orders.recordOfflinePayment(wa.id, { method: "UPI", reference: "UPI-4512 9988", receivedOn: "2026-12-05" }, ADMIN);
  assert.equal(paid.paymentStatus, "PAID");
  assert.equal(paid.offlinePayment?.amountPaise, paid.totalPaise, "always the full order total");
  assert.equal(paid.offlinePayment?.recordedBy, ADMIN.email);
  assert.equal(paid.razorpayPaymentId, undefined, "kept apart from Razorpay");
  assert.equal(paid.paidAt, undefined, "paidAt stays the Razorpay payment time");
  await rejectsRule(ctx.orders.recordOfflinePayment(wa.id, { method: "CASH", receivedOn: "2026-12-05" }, ADMIN), "already_paid");
  const { order: online } = await paidOnlineOrder(ctx, 1, "50ml");
  await rejectsRule(ctx.orders.recordOfflinePayment(online.id, { method: "CASH", receivedOn: "2026-12-05" }, ADMIN), "not_whatsapp_order");
  // A WhatsApp order still never becomes paid through Razorpay.
  assert.equal((await ctx.orders.markPaid(big.id, { id: "pay_LIFEWAFORGE1", order_id: "order_LIFEWAFORGE1", amount: big.totalPaise, currency: "INR", status: "captured" }, "webhook")).outcome, "rejected");
  const h = await ctx.orders.history(wa.id);
  assert.ok(h.some((e) => e.action === "offline_payment_recorded" && e.fromPayment === "PENDING" && e.toPayment === "PAID" && e.actor === ADMIN.email));
  console.log("   ✓ enquiry → CONFIRMED takes stock atomically (shortage refused, races safe); offline UPI/cash only after confirmation, full amount, separate from Razorpay");
}

console.log("5. Cancellation restores stock exactly once...");
{
  const ctx = await setup();
  const { order } = await paidOnlineOrder(ctx, 2);
  assert.equal(await ctx.stockOf("30ml"), 3);
  await rejectsRule(ctx.orders.changeStatus(order.id, "CANCELLED", ADMIN), "reason_required", 400);
  await ctx.orders.changeStatus(order.id, "PROCESSING", ADMIN);
  const cancelled = await ctx.orders.changeStatus(order.id, "CANCELLED", ADMIN, { note: "Out of delivery area" });
  assert.equal(await ctx.stockOf("30ml"), 5, "2 given back");
  assert.equal(cancelled.stockRestored, true);
  assert.equal(cancelled.paymentStatus, "PAID", "cancelling does not refund by itself");
  assert.match(cancelled.paymentAttention ?? "", /refund/);
  assert.deepEqual(cancelled.cancellation && [cancelled.cancellation.reason, cancelled.cancellation.by], ["Out of delivery area", ADMIN.email]);
  await rejectsRule(ctx.orders.changeStatus(order.id, "CANCELLED", ADMIN, { note: "again" }), "transition_not_allowed");
  assert.equal(await ctx.stockOf("30ml"), 5, "never restored twice");
  assert.ok((await ctx.orders.history(order.id)).some((h) => h.action === "stock_restored"));

  // Unpaid online order: cancelled without touching stock.
  const s = await startOnlineCheckout(ctx.deps, { idempotencyKey: newKey(), customer: CUSTOMER, items: [{ productId: "black-velvet", variantId: "30ml", quantity: 1 }] }, newIp());
  if (s.status !== "pending") throw new Error("unreachable");
  const c2 = await ctx.orders.changeStatus(s.orderId, "CANCELLED", ADMIN, { note: "Abandoned checkout" });
  assert.equal(c2.stockRestored, false);
  assert.equal(c2.paymentAttention, undefined);
  assert.equal(await ctx.stockOf("30ml"), 5);
  // A payment arriving afterwards: recorded and flagged, order stays cancelled, no stock taken.
  const p = ctx.fake.pay(s.razorpayOrderId);
  const late = await handleRazorpayWebhook(ctx.deps, ...((): [string, string, string] => {
    const body = JSON.stringify({ event: "payment.captured", payload: { payment: { entity: ctx.fake.payments.get(p.razorpay_payment_id) } } });
    return [body, webhookSignature(body, WEBHOOK_SECRET), "evt_LIFE_LATE01"];
  })());
  assert.equal(late.outcome, "paid");
  const after = (await ctx.orders.get(s.orderId))!;
  assert.equal(after.orderStatus, "CANCELLED");
  assert.equal(after.paymentStatus, "PAID");
  assert.match(after.paymentAttention ?? "", /captured after the order was cancelled/);
  assert.equal(await ctx.stockOf("30ml"), 5);
  // An authorization for a cancelled order is never captured.
  const s3 = await startOnlineCheckout(ctx.deps, { idempotencyKey: newKey(), customer: CUSTOMER, items: [{ productId: "black-velvet", variantId: "50ml", quantity: 1 }] }, newIp());
  if (s3.status !== "pending") throw new Error("unreachable");
  await ctx.orders.changeStatus(s3.orderId, "CANCELLED", ADMIN, { note: "Customer changed mind" });
  const auth = ctx.fake.pay(s3.razorpayOrderId, { status: "authorized" });
  const r = await signed(ctx.deps, { event: "payment.authorized", payload: { payment: { entity: ctx.fake.payments.get(auth.razorpay_payment_id) } } }, "evt_LIFE_AUTH01");
  assert.equal(r.outcome, "not_captured:authorized");
  assert.ok(!ctx.fake.calls.some((c) => c.startsWith(`capture:${auth.razorpay_payment_id}`)), "no charge for a cancelled order");

  // Shortage at payment: only what was taken is given back.
  const ctx2 = await setup();
  const k = newKey();
  const s4 = await startOnlineCheckout(ctx2.deps, { idempotencyKey: k, customer: CUSTOMER, items: [{ productId: "black-velvet", variantId: "30ml", quantity: 5 }] }, newIp());
  if (s4.status !== "pending") throw new Error("unreachable");
  const v = (await ctx2.repo.get({ pk: keys.product("black-velvet").pk, sk: "VARIANT#30ml" }, productVariantItemSchema))!;
  await ctx2.repo.replace({ ...v, stockQuantity: 3 }, productVariantItemSchema, v.version);
  const p4 = ctx2.fake.pay(s4.razorpayOrderId);
  await verifyCheckoutPayment(ctx2.deps, { orderId: s4.orderId, idempotencyKey: k, ...p4 });
  const short = (await ctx2.orders.get(s4.orderId))!;
  assert.deepEqual(short.stockDeductions?.map((d) => d.quantity), [3]);
  assert.match(short.stockIssue ?? "", /Stock was short/);
  await ctx2.orders.changeStatus(s4.orderId, "CANCELLED", ADMIN, { note: "Could not fulfil" });
  assert.equal(await ctx2.stockOf("30ml"), 3, "the 3 taken come back, not 5");
  console.log("   ✓ unshipped cancellation restores recorded stock once; reason required; late payments flagged, never captured or stocked for cancelled orders");
}

console.log("6. Refunds from signed webhooks: partial, full, duplicates, extra payments...");
{
  const ctx = await setup();
  const { order } = await paidOnlineOrder(ctx, 2); // ₹800
  const payment = ctx.fake.payments.get(order.razorpayPaymentId!)!;
  const r1 = await signed(ctx.deps, refundEvent("refund.created", { id: "rfnd_LIFE000001", payment_id: payment.id, amount: 30000, status: "pending" }, payment), "evt_LIFE_R1");
  assert.equal(r1.outcome, "refund_pending");
  assert.equal((await ctx.orders.get(order.id))!.paymentStatus, "PAID", "a pending refund changes nothing yet");
  await signed(ctx.deps, refundEvent("refund.processed", { id: "rfnd_LIFE000001", payment_id: payment.id, amount: 30000, status: "processed" }, payment), "evt_LIFE_R2");
  let o = (await ctx.orders.get(order.id))!;
  assert.equal(o.paymentStatus, "PARTIALLY_REFUNDED");
  assert.equal(o.refundedPaise, 30000);
  // Same delivery again, and the same refund under another event: no double counting.
  assert.equal((await signed(ctx.deps, refundEvent("refund.processed", { id: "rfnd_LIFE000001", payment_id: payment.id, amount: 30000, status: "processed" }, payment), "evt_LIFE_R2")).status, "duplicate");
  await signed(ctx.deps, refundEvent("payment.refunded", { id: "rfnd_LIFE000001", payment_id: payment.id, amount: 30000, status: "processed" }, payment), "evt_LIFE_R3");
  // A late "pending" never undoes a processed refund.
  await signed(ctx.deps, refundEvent("refund.created", { id: "rfnd_LIFE000001", payment_id: payment.id, amount: 30000, status: "pending" }, payment), "evt_LIFE_R4");
  o = (await ctx.orders.get(order.id))!;
  assert.equal(o.refundedPaise, 30000);
  assert.equal(o.refunds.length, 1);
  // Fulfilment still possible after a partial refund.
  assert.equal(adminTransitionProblem(o, "PROCESSING"), null);
  // Failed refund: recorded, no change.
  await signed(ctx.deps, refundEvent("refund.failed", { id: "rfnd_LIFE000002", payment_id: payment.id, amount: 50000, status: "failed" }, payment), "evt_LIFE_R5");
  assert.equal((await ctx.orders.get(order.id))!.refundedPaise, 30000);
  // The rest: fully refunded.
  await signed(ctx.deps, refundEvent("refund.processed", { id: "rfnd_LIFE000003", payment_id: payment.id, amount: 50000, status: "processed" }, payment), "evt_LIFE_R6");
  o = (await ctx.orders.get(order.id))!;
  assert.equal(o.paymentStatus, "REFUNDED");
  assert.equal(o.refundedPaise, 80000);
  assert.ok(adminTransitionProblem(o, "PROCESSING"), "a fully refunded order cannot be fulfilled");
  const h = await ctx.orders.history(order.id);
  assert.ok(h.some((e) => e.action === "refund_processed" && e.fromPayment === "PARTIALLY_REFUNDED" && e.toPayment === "REFUNDED"));

  // Refund of a duplicate (extra) payment: recorded, payment status unchanged.
  const { order: o2 } = await paidOnlineOrder(ctx, 1, "50ml");
  const p2 = ctx.fake.payments.get(o2.razorpayPaymentId!)!;
  await signed(ctx.deps, { event: "payment.captured", payload: { payment: { entity: { ...p2, id: "pay_LIFEEXTRA001" } } } }, "evt_LIFE_X1");
  await signed(ctx.deps, refundEvent("refund.processed", { id: "rfnd_LIFEEXTRA1", payment_id: "pay_LIFEEXTRA001", amount: p2.amount, status: "processed" }, { ...p2, id: "pay_LIFEEXTRA001" }), "evt_LIFE_X2");
  const o2after = (await ctx.orders.get(o2.id))!;
  assert.equal(o2after.paymentStatus, "PAID");
  assert.equal(o2after.refundedPaise, 0);
  assert.equal(o2after.refunds[0].extraPayment, true);
  // Malformed refund entity: acknowledged, ignored.
  assert.equal((await signed(ctx.deps, refundEvent("refund.processed", { id: "bad", payment_id: p2.id, amount: 1, status: "processed" }, p2), "evt_LIFE_X3")).outcome, "refund_missing");
  console.log("   ✓ pending→processed, PARTIALLY_REFUNDED→REFUNDED; idempotent per event and per refund; extra-payment refunds kept apart");
}

console.log("7. Customers: one record per mobile number, order history...");
{
  const ctx = await setup();
  const { order: first } = await paidOnlineOrder(ctx, 1);
  const wa = await whatsappOrder(ctx, 1);
  await createLegacyWhatsAppOrder(ctx.deps, { idempotencyKey: newKey(), customer: { ...CUSTOMER, name: "Asha R.", phone: "+91 98765 43210" }, items: [{ productId: "black-velvet", variantId: "50ml", quantity: 1 }] }, newIp());
  await createLegacyWhatsAppOrder(ctx.deps, { idempotencyKey: newKey(), customer: { ...CUSTOMER, name: "Someone Else", phone: "9000000001" }, items: [{ productId: "black-velvet", variantId: "50ml", quantity: 1 }] }, newIp());
  const asha = (await ctx.orders.getCustomer("IN9876543210"))!;
  assert.equal(asha.orderCount, 3);
  assert.equal(asha.name, "Asha R.", "name from the latest order");
  assert.equal(asha.firstOrderAt, first.createdAt);
  const ids = (await ctx.orders.listCustomerOrderIds("IN9876543210")).orderIds;
  assert.equal(ids.length, 3);
  assert.equal(ids[2], first.id, "newest first");
  assert.ok(ids.includes(wa.id));
  const all = await ctx.orders.listCustomers();
  assert.deepEqual(all.items.map((c) => c.id), ["IN9000000001", "IN9876543210"], "most recent order first");
  // Re-using a checkout key does not count an order twice.
  const key = newKey();
  await createLegacyWhatsAppOrder(ctx.deps, { idempotencyKey: key, customer: { ...CUSTOMER, phone: "9000000002" }, items: [{ productId: "black-velvet", variantId: "50ml", quantity: 1 }] }, newIp());
  await createLegacyWhatsAppOrder(ctx.deps, { idempotencyKey: key, customer: { ...CUSTOMER, phone: "9000000002" }, items: [{ productId: "black-velvet", variantId: "50ml", quantity: 1 }] }, newIp());
  assert.equal((await ctx.orders.getCustomer("IN9000000002"))!.orderCount, 1);
  console.log("   ✓ customer record and order pointers written with each new order; counts exact; newest-first listings");
}

console.log("8. Returns and refund requests: customer request, admin decision...");
{
  const ctx = await setup();
  const { order } = await paidOnlineOrder(ctx, 2);
  const line = { productId: "black-velvet", variantId: "30ml", quantity: 1 };
  const reason = "The bottle arrived with a broken cap.";
  await rejectsRule(ctx.returns.requestReturn(order.id, { reason, items: [line] }), "return_not_allowed", 409);
  for (const s of ["PROCESSING", "PACKED"] as const) await ctx.orders.changeStatus(order.id, s, ADMIN);
  await ctx.orders.changeStatus(order.id, "SHIPPED", ADMIN, { shipment: SHIPMENT });
  await ctx.orders.changeStatus(order.id, "DELIVERED", ADMIN);

  await rejectsRule(ctx.returns.requestReturn(order.id, { reason: "bad", items: [line] }), "invalid_request", 400);
  await rejectsRule(ctx.returns.requestReturn(order.id, { reason, items: [{ ...line, quantity: 3 }] }), "invalid_request", 400);
  await rejectsRule(ctx.returns.requestReturn(order.id, { reason, items: [{ ...line, variantId: "50ml" }] }), "invalid_request", 400);
  const req = await ctx.returns.requestReturn(order.id, { reason, items: [line] });
  assert.equal(req.status, "REQUESTED");
  assert.equal(req.requestedVia, "tracking");
  await rejectsRule(ctx.returns.requestReturn(order.id, { reason, items: [line] }), "return_not_allowed", 409);
  assert.equal((await ctx.returns.listForOrder(order.id)).length, 1);
  assert.deepEqual((await ctx.returns.list()).items.map((r) => r.id), [req.id]);

  await rejectsRule(ctx.returns.decide(order.id, req.id, "REJECTED", ADMIN), "reason_required", 400);
  await rejectsRule(ctx.returns.complete(order.id, req.id, ADMIN), "not_approved");
  await rejectsRule(ctx.returns.decide(order.id, req.id, "APPROVED", ADMIN, { refundAmountPaise: 999999 }), "amount_too_high", 400);
  const approved = await ctx.returns.decide(order.id, req.id, "APPROVED", ADMIN, { note: "Send it back", refundAmountPaise: 40000 });
  assert.equal(approved.status, "APPROVED");
  assert.equal(approved.decision?.by, ADMIN.email);
  await rejectsRule(ctx.returns.decide(order.id, req.id, "REJECTED", ADMIN, { note: "changed mind" }), "already_decided");
  const done = await ctx.returns.complete(order.id, req.id, ADMIN, "Refund issued in Razorpay");
  assert.equal(done.status, "COMPLETED");
  const h = await ctx.orders.history(order.id);
  assert.deepEqual(h.filter((e) => e.action.startsWith("return_")).map((e) => e.action), ["return_requested", "return_approved", "return_completed"]);
  assert.equal((await ctx.orders.get(order.id))!.orderStatus, "DELIVERED", "a return request never changes the order status by itself");

  // Admin-recorded refund request.
  await rejectsRule(ctx.returns.recordRefundRequest(order.id, { reason: "Goodwill", amountPaise: 90000 }, ADMIN), "amount_too_high", 400);
  const rr = await ctx.returns.recordRefundRequest(order.id, { reason: "Goodwill refund", amountPaise: 10000 }, ADMIN);
  assert.equal(rr.type, "REFUND");
  assert.equal(rr.status, "APPROVED");
  const wa = await whatsappOrder(ctx, 1);
  await rejectsRule(ctx.returns.recordRefundRequest(wa.id, { reason: "n/a", amountPaise: 100 }, ADMIN), "not_refundable");

  // Return period: not set by default (no automatic limit); applied when configured.
  const delivered = (await ctx.orders.get(order.id))!;
  const settings = await ctx.returns.getSettings();
  assert.deepEqual(settings, { customerRequestsEnabled: true, windowDays: null });
  const later = new Date(Date.parse(delivered.statusTimes.DELIVERED!) + 40 * 86400000);
  assert.equal(customerReturnProblem(delivered, [], settings, later), null);
  assert.match(customerReturnProblem(delivered, [], { ...settings, windowDays: 30 }, later) ?? "", /within 30 days/);
  assert.match(customerReturnProblem(delivered, [], { ...settings, customerRequestsEnabled: false }, later) ?? "", /not available/);
  console.log("   ✓ requests only after delivery, for ordered items; one open request; admin approval/rejection required; refund requests bounded; return period configurable (unset by default)");
}

console.log("9. Backfill: dry run writes nothing; apply is complete and repeatable...");
{
  const { client, repo, orders } = await setup();
  client.seed(TABLE, legacyOrder());
  client.seed(TABLE, legacyOrder({ id: "LF20261202-LEGACY0002", pk: "ORDER#LF20261202-LEGACY0002", createdAt: "2026-12-02T09:00:00.000Z", GSI1SK: "CREATED#2026-12-02T09:00:00.000Z#LF20261202-LEGACY0002", channel: "whatsapp", orderStatus: "WHATSAPP_ENQUIRY", paymentStatus: "NOT_APPLICABLE", razorpayOrderId: undefined, razorpayPaymentId: undefined, paidAt: undefined, stockAdjusted: false, customer: { ...(legacyOrder().customer as object), name: "Ravi K." } }));
  // One order already in the new model (created after the update).
  await createLegacyWhatsAppOrder({ orders, loadProduct: (id: string) => getProductWithVariants(repo, id) }, { idempotencyKey: newKey(), customer: CUSTOMER, items: [{ productId: "black-velvet", variantId: "50ml", quantity: 1 }] }, newIp());
  const before = JSON.stringify(client.dump(TABLE));

  const dry = await backfillOrders(repo, { apply: false });
  assert.equal(JSON.stringify(client.dump(TABLE)), before, "a dry run writes nothing");
  assert.equal(dry.ordersScanned, 3);
  assert.deepEqual(dry.ordersToUpdate.sort(), ["LF20261201-LEGACY0001", "LF20261202-LEGACY0002"]);
  assert.equal(dry.pointersToCreate, 2);
  assert.equal(dry.customersToCreate, 1, "Ravi");
  assert.equal(dry.customersToUpdate, 0, "Asha's summary is already right");
  assert.deepEqual(dry.problems, []);
  // Legacy orders are missing from the status lists until the backfill.
  assert.equal((await orders.listByStatus("CONFIRMED")).items.length, 0);

  const applied = await backfillOrders(repo, { apply: true });
  assert.deepEqual(applied.problems, []);
  const stored = client.dump(TABLE).find((i) => i.pk === "ORDER#LF20261201-LEGACY0001")!;
  assert.equal(stored.lifecycleStatus, "CONFIRMED");
  assert.equal(stored.lifecyclePayment, "PAID");
  assert.equal(stored.orderStatus, "PAID", "first-release values unchanged");
  assert.equal(stored.paymentStatus, "CAPTURED");
  assert.equal(stored.GSI2PK, "ORDER_STATUS#CONFIRMED");
  assert.equal(stored.updatedAt, "2026-12-01T10:02:00.000Z", "a migration is not a business update");
  assert.equal(stored.version, 4);
  assert.deepEqual((await orders.listByStatus("CONFIRMED")).items.map((o) => o.id), ["LF20261201-LEGACY0001"]);
  assert.deepEqual((await orders.listByStatus("WHATSAPP_ENQUIRY")).items.length, 2);
  const ravi = (await orders.getCustomer("IN9123456780"))!;
  assert.equal(ravi.orderCount, 2);
  assert.equal(ravi.name, "Ravi K.", "from the latest order");
  assert.equal((await orders.listCustomerOrderIds("IN9123456780")).orderIds.length, 2);

  const again = await backfillOrders(repo, { apply: true });
  assert.deepEqual([again.ordersToUpdate.length, again.pointersToCreate, again.customersToCreate, again.customersToUpdate], [0, 0, 0, 0], "repeatable: nothing left to do");
  // An unreadable item is reported, not guessed.
  client.seed(TABLE, legacyOrder({ id: "LF20261203-BROKEN0001", pk: "ORDER#LF20261203-BROKEN0001", GSI1SK: "CREATED#2026-12-03T00:00:00.000Z#LF20261203-BROKEN0001", totalPaise: "lots" }));
  const broken = await backfillOrders(repo, { apply: false });
  assert.equal(broken.problems.length, 1);
  assert.match(broken.problems[0], /LF20261203-BROKEN0001: cannot be read/);
  console.log("   ✓ dry run read-only; apply stores new statuses + status index + customer records, keeps updatedAt; second run is a no-op; bad items reported");
}

console.log("10. Rollback safety: the first release reads and acts correctly on every order the new code writes...");
{
  const ctx = await setup();
  const storedOf = (id: string) => ctx.client.dump(TABLE).find((i) => i.pk === `ORDER#${id}` && i.sk === "META")!;
  const asFirstRelease = (id: string) => firstReleaseOrderSchema.parse(storedOf(id));

  // Online: pending, failed, paid, each fulfilment step, refunded, cancelled (paid and unpaid).
  const s = await startOnlineCheckout(ctx.deps, { idempotencyKey: newKey(), customer: CUSTOMER, items: [{ productId: "black-velvet", variantId: "50ml", quantity: 1 }] }, newIp());
  if (s.status !== "pending") throw new Error("unreachable");
  let old = asFirstRelease(s.orderId);
  assert.deepEqual([old.orderStatus, old.paymentStatus], ["PENDING", "CREATED"]);
  assert.ok(firstReleaseAllowsPayment(old), "the shopper can still pay a pending order");
  await ctx.orders.markFailed(s.orderId, { code: "BAD_REQUEST_ERROR" }, "webhook");
  old = asFirstRelease(s.orderId);
  assert.deepEqual([old.orderStatus, old.paymentStatus], ["PAYMENT_FAILED", "FAILED"]);
  assert.ok(firstReleaseAllowsPayment(old));

  const { order } = await paidOnlineOrder(ctx, 1);
  const expected: Record<string, [string, string]> = {
    CONFIRMED: ["PAID", "CAPTURED"],
    PROCESSING: ["PROCESSING", "CAPTURED"],
    PACKED: ["PROCESSING", "CAPTURED"],
    SHIPPED: ["SHIPPED", "CAPTURED"],
    OUT_FOR_DELIVERY: ["SHIPPED", "CAPTURED"],
    DELIVERED: ["DELIVERED", "CAPTURED"],
  };
  for (const [status, legacy] of Object.entries(expected)) {
    if (status !== "CONFIRMED") await ctx.orders.changeStatus(order.id, status as never, ADMIN, status === "SHIPPED" ? { shipment: SHIPMENT } : {});
    old = asFirstRelease(order.id);
    assert.deepEqual([old.orderStatus, old.paymentStatus], legacy, `${status} as the first release sees it`);
    assert.ok(firstReleaseTreatsAsPaid(old) && !firstReleaseAllowsPayment(old), `${status}: paid, never charged again`);
  }
  const payment = ctx.fake.payments.get(order.razorpayPaymentId!)!;
  await signed(ctx.deps, refundEvent("refund.processed", { id: "rfnd_ROLLBACK001", payment_id: payment.id, amount: payment.amount, status: "processed" }, payment), "evt_RB_1");
  assert.equal((await ctx.orders.get(order.id))!.paymentStatus, "REFUNDED");
  assert.ok(firstReleaseTreatsAsPaid(asFirstRelease(order.id)), "refunded: still never charged again");

  const { order: toCancel } = await paidOnlineOrder(ctx, 1);
  await ctx.orders.changeStatus(toCancel.id, "CANCELLED", ADMIN, { note: "Customer request" });
  old = asFirstRelease(toCancel.id);
  assert.deepEqual([old.orderStatus, old.paymentStatus], ["CANCELLED", "CAPTURED"]);
  assert.ok(!firstReleaseAllowsPayment(old));

  // WhatsApp: enquiry, confirmed, offline paid: never paid in the first release's eyes.
  const wa = await whatsappOrder(ctx, 1);
  for (const step of ["enquiry", "confirm", "pay"] as const) {
    if (step === "confirm") await ctx.orders.changeStatus(wa.id, "CONFIRMED", ADMIN);
    if (step === "pay") await ctx.orders.recordOfflinePayment(wa.id, { method: "CASH", receivedOn: "2026-12-05" }, ADMIN);
    old = asFirstRelease(wa.id);
    assert.equal(old.paymentStatus, "NOT_APPLICABLE", `WhatsApp (${step}): never a Razorpay payment`);
    assert.ok(!firstReleaseAllowsPayment(old));
  }
  assert.equal(asFirstRelease(wa.id).orderStatus, "PROCESSING", "a confirmed WhatsApp order reads as in progress");

  // The first release writing an order (it drops attributes it does not know): the new code still reads it.
  const rewritten = { ...asFirstRelease(order.id), version: storedOf(order.id).version as number + 1, extraPaymentIds: ["pay_ROLLBACKX001"] };
  ctx.client.seed(TABLE, rewritten);
  const back = (await ctx.orders.get(order.id))!;
  assert.equal(back.orderStatus, "DELIVERED");
  assert.equal(back.paymentStatus, "PAID", "translated back from the first-release value");
  assert.equal(back.shipment, undefined, "fields the first release dropped are gone from the order…");
  assert.ok((await ctx.orders.history(order.id)).some((h) => h.action === "status_changed" && h.toStatus === "SHIPPED"), "…but the history items (separate) keep the record");
  console.log("   ✓ every status the new code writes parses in the first release; paid stays paid, WhatsApp never paid, closed stays closed; first-release writes still readable");
}

console.log("All order lifecycle tests passed.");
