/**
 * Stage 3: branded payment receipt. Every scenario runs through the real
 * checkout, verification and webhook code (Razorpay replaced by an in-memory
 * fake, DynamoDB by the shared fake): a receipt exists only for a payment the
 * server verified as captured.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { AuditService } from "../src/lib/db/audit";
import { createProduct, getProductWithVariants } from "../src/lib/db/products-service";
import { Repository } from "../src/lib/db/repository";
import {
  handleRazorpayWebhook,
  recordCheckoutEvent,
  startOnlineCheckout,
  verifyCheckoutPayment,
  type CheckoutDeps,
} from "../src/lib/orders/checkout";
import { createLegacyWhatsAppOrder } from "./helpers/legacy-whatsapp-order";
import { OrdersService } from "../src/lib/orders/orders-service";
import { buildPaymentReceipt, NO_RECEIPT_MESSAGE, paymentMethodLabel, receiptNumberFor, type ReceiptResult } from "../src/lib/orders/receipt";
import { orderItemSchema, toStoredOrder, type OrderItem } from "../src/lib/orders/schemas";
import type { RazorpayApi, RazorpayPayment } from "../src/lib/payments/razorpay-client";
import { paymentSignature, webhookSignature } from "../src/lib/payments/razorpay-signature";
import { InMemoryDynamoClient } from "./helpers/in-memory-dynamo";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (f: string) => readFileSync(path.join(root, f), "utf8");

// Test-only values (not real credentials).
const KEY_SECRET = "test_key_secret_for_receipt_tests";
const WEBHOOK_SECRET = "test_webhook_secret_for_receipt_tests";
const ADMIN = { email: "admin@luftansa.com" };
const CUSTOMER = {
  name: "Asha Rao",
  phone: "+91 98765 43210",
  email: "asha@example.com",
  addressLine1: "12 MG Road, Flat 3B",
  addressLine2: "Near City Park",
  city: "Kadapa",
  state: "Andhra Pradesh",
  pincode: "516001",
};

class FakeRazorpay implements RazorpayApi {
  orders = new Map<string, { id: string; amount: number; currency: string; status: string }>();
  payments = new Map<string, RazorpayPayment>();
  private n = 0;
  async createOrder(input: { amount: number; currency: string }) {
    const id = `order_RCPT${String(++this.n).padStart(8, "0")}`;
    const order = { id, amount: input.amount, currency: input.currency, status: "created" };
    this.orders.set(id, order);
    return order;
  }
  async fetchPayment(id: string) {
    const p = this.payments.get(id);
    if (!p) throw new Error("not found");
    return { ...p };
  }
  async capturePayment(id: string, amount: number) {
    const p = this.payments.get(id)!;
    if (p.status !== "authorized" || p.amount !== amount) throw new Error("cannot capture");
    p.status = "captured";
    return { ...p };
  }
  /** The shopper pays in the Checkout window: returns what the browser would send to /verify. */
  pay(orderId: string, opts: { amount?: number; status?: string; method?: string } = {}) {
    const order = this.orders.get(orderId)!;
    const id = `pay_RCPT${String(++this.n).padStart(8, "0")}`;
    this.payments.set(id, { id, order_id: orderId, amount: opts.amount ?? order.amount, currency: "INR", status: opts.status ?? "captured", method: opts.method ?? "upi" });
    return { razorpay_order_id: orderId, razorpay_payment_id: id, razorpay_signature: paymentSignature(orderId, id, KEY_SECRET) };
  }
}

async function setup() {
  const repo = new Repository(new InMemoryDynamoClient() as never, "luftansa-receipt-test");
  const audit = new AuditService(repo);
  await createProduct(repo, audit, ADMIN.email, {
    id: "black-velvet",
    name: "Black Velvet",
    status: "ACTIVE",
    variants: [
      { id: "30ml", capacity: 30, unit: "ml", priceInr: 400, stockQuantity: 50 },
      { id: "50ml", capacity: 50, unit: "ml", priceInr: 630, stockQuantity: 50 },
    ],
  });
  const fake = new FakeRazorpay();
  const deps: CheckoutDeps = {
    repo,
    orders: new OrdersService(repo),
    loadProduct: (id) => getProductWithVariants(repo, id),
    razorpay: { config: { keyId: "rzp_test_RECEIPT000001", keySecret: KEY_SECRET, webhookSecret: WEBHOOK_SECRET, mode: "test" }, api: fake },
  };
  return { repo, fake, deps };
}

let seq = 0;
const newKey = () => `receipt-key-${Date.now().toString(36)}-${(++seq).toString().padStart(6, "0")}`;
const newIp = () => `198.51.100.${(seq % 250) + 1}`;
const ITEMS = [
  { productId: "black-velvet", variantId: "30ml", quantity: 2 },
  { productId: "black-velvet", variantId: "50ml", quantity: 1 },
];

async function startOrder(deps: CheckoutDeps) {
  const key = newKey();
  const s = await startOnlineCheckout(deps, { idempotencyKey: key, customer: CUSTOMER, items: ITEMS }, newIp());
  if (s.status !== "pending") throw new Error("unreachable");
  return { key, orderId: s.orderId, razorpayOrderId: s.razorpayOrderId };
}

const receiptOf = async (deps: CheckoutDeps, orderId: string): Promise<ReceiptResult> => buildPaymentReceipt((await deps.orders.get(orderId))!);
const reasonOf = async (deps: CheckoutDeps, orderId: string) => {
  const r = await receiptOf(deps, orderId);
  return r.ok ? "RECEIPT" : r.reason;
};
const signed = (deps: CheckoutDeps, body: object, eventId: string) => {
  const raw = JSON.stringify(body);
  return handleRazorpayWebhook(deps, raw, webhookSignature(raw, WEBHOOK_SECRET), eventId);
};
const paymentEvent = (event: string, payment: RazorpayPayment) => ({ entity: "event", event, payload: { payment: { entity: { entity: "payment", ...payment } } } });
const todayInIndia = () => new Date(Date.now() + 5.5 * 3600 * 1000).toISOString().slice(0, 10);

console.log("--- Payment receipt tests ---");

console.log("1. Successful payment (verified with Razorpay): full receipt...");
{
  const { deps, fake } = await setup();
  const { key, orderId, razorpayOrderId } = await startOrder(deps);
  assert.equal(await reasonOf(deps, orderId), "payment_pending", "no receipt before payment");
  const paid = fake.pay(razorpayOrderId);
  assert.equal((await verifyCheckoutPayment(deps, { orderId, idempotencyKey: key, ...paid })).status, "paid");

  const order = (await deps.orders.get(orderId))!;
  const r = buildPaymentReceipt(order);
  assert.ok(r.ok, "receipt after a verified payment");
  const rc = r.receipt;
  assert.equal(rc.receiptNumber, `LFR-${orderId.slice(2)}`);
  assert.equal(rc.receiptNumber, receiptNumberFor(orderId));
  assert.match(rc.receiptNumber, /^LFR-[0-9]{8}-[A-Z0-9]{10}$/);
  assert.equal(rc.orderId, orderId);
  assert.equal(rc.orderedAt, order.createdAt);
  assert.equal(rc.paidAt, order.paidAt);
  assert.deepEqual(rc.customer, {
    name: "Asha Rao",
    phone: "+91 98765 43210",
    email: "asha@example.com",
    addressLines: ["12 MG Road, Flat 3B", "Near City Park", "Kadapa, Andhra Pradesh – 516001"],
  });
  assert.deepEqual(
    rc.lines.map((l) => [l.productName, l.quantity, l.unitPricePaise, l.lineTotalPaise]),
    [
      [order.items[0].productName, 2, 40000, 80000],
      [order.items[1].productName, 1, 63000, 63000],
    ],
  );
  assert.ok(rc.lines.every((l) => l.detail.includes("ml")), "size shown on each line");
  assert.equal(rc.subtotalPaise, 143000);
  assert.equal(rc.deliveryPaise, 0, "delivery ₹0");
  assert.equal(rc.totalPaidPaise, 143000);
  assert.equal(rc.totalPaidPaise, fake.payments.get(paid.razorpay_payment_id)!.amount, "total paid = the captured amount");
  assert.equal(rc.paymentMethod, "UPI via Razorpay");
  assert.equal(rc.paymentReference, paid.razorpay_payment_id);
  assert.equal(rc.paymentStatus, "PAID");
  assert.equal(rc.refundedPaise, 0);
  // Built from stored facts only: the same order always gives the same receipt.
  assert.deepEqual(buildPaymentReceipt((await deps.orders.get(orderId))!), r);
  // Method labels: known Razorpay methods named, unknown ones never guessed.
  assert.equal(paymentMethodLabel("card"), "Card via Razorpay");
  assert.equal(paymentMethodLabel("netbanking"), "Net banking via Razorpay");
  assert.equal(paymentMethodLabel(undefined), "Online payment via Razorpay");
  assert.equal(paymentMethodLabel("something_new"), "Online payment via Razorpay");

  // Paid by a signed webhook only (customer closed the tab before /verify).
  const s2 = await startOrder(deps);
  const p2 = fake.pay(s2.razorpayOrderId, { method: "card" });
  assert.equal((await signed(deps, paymentEvent("payment.captured", fake.payments.get(p2.razorpay_payment_id)!), "evt_RCPT_W1")).outcome, "paid");
  const r2 = await receiptOf(deps, s2.orderId);
  assert.ok(r2.ok && r2.receipt.paymentMethod === "Card via Razorpay" && r2.receipt.paymentReference === p2.razorpay_payment_id, "receipt after a signed webhook");

  // Authorized payment captured by the server for the stored amount: receipt.
  const s3 = await startOrder(deps);
  const p3 = fake.pay(s3.razorpayOrderId, { status: "authorized" });
  assert.equal((await verifyCheckoutPayment(deps, { orderId: s3.orderId, idempotencyKey: s3.key, ...p3 })).status, "paid");
  assert.equal(await reasonOf(deps, s3.orderId), "RECEIPT");
  console.log("   ✓ receipt number, order ID, dates, customer, lines, subtotal, ₹0 delivery, total paid, method and payment ID");
}

console.log("2. Pending payments: no receipt...");
{
  const { deps, fake } = await setup();
  const { key, orderId, razorpayOrderId } = await startOrder(deps);
  assert.equal(await reasonOf(deps, orderId), "payment_pending", "order created, not paid");
  // Valid signature, but Razorpay has not captured the payment.
  const created = fake.pay(razorpayOrderId, { status: "created" });
  assert.equal((await verifyCheckoutPayment(deps, { orderId, idempotencyKey: key, ...created })).status, "pending");
  assert.equal(await reasonOf(deps, orderId), "payment_pending");
  // Checkout window closed.
  await recordCheckoutEvent(deps, { orderId, idempotencyKey: key, kind: "dismissed" });
  assert.equal(await reasonOf(deps, orderId), "payment_pending");
  // A signed webhook for a payment that is not captured.
  const authorizedElsewhere = { ...fake.payments.get(created.razorpay_payment_id)!, status: "created" };
  assert.equal((await signed(deps, paymentEvent("order.paid", authorizedElsewhere), "evt_RCPT_P1")).outcome, "not_captured:created");
  assert.equal(await reasonOf(deps, orderId), "payment_pending");
  console.log("   ✓ created, uncaptured and dismissed payments get no receipt");
}

console.log("3. Failed payments: no receipt...");
{
  const { deps, fake } = await setup();
  const a = await startOrder(deps);
  const failed = fake.pay(a.razorpayOrderId, { status: "failed" });
  assert.equal((await verifyCheckoutPayment(deps, { orderId: a.orderId, idempotencyKey: a.key, ...failed })).status, "failed");
  assert.equal(await reasonOf(deps, a.orderId), "payment_failed");

  const b = await startOrder(deps);
  await recordCheckoutEvent(deps, { orderId: b.orderId, idempotencyKey: b.key, kind: "failed", error: { description: "Declined" } });
  assert.equal(await reasonOf(deps, b.orderId), "payment_failed", "browser-reported failure");

  const c = await startOrder(deps);
  const fail = { id: "pay_RCPTFAILED01", order_id: c.razorpayOrderId, amount: 143000, currency: "INR", status: "failed", error_description: "Card declined" } as RazorpayPayment;
  assert.equal((await signed(deps, paymentEvent("payment.failed", fail), "evt_RCPT_F1")).outcome, "payment_failed");
  assert.equal(await reasonOf(deps, c.orderId), "payment_failed", "signed payment.failed webhook");

  // A failed attempt followed by a successful verified retry: receipt for the successful payment.
  const ok = fake.pay(c.razorpayOrderId);
  assert.equal((await verifyCheckoutPayment(deps, { orderId: c.orderId, idempotencyKey: c.key, ...ok })).status, "paid");
  const r = await receiptOf(deps, c.orderId);
  assert.ok(r.ok && r.receipt.paymentReference === ok.razorpay_payment_id, "receipt names the successful payment, not the failed one");
  console.log("   ✓ failed payments (verify, browser report, webhook) get no receipt; a verified retry does");
}

console.log("4. Cancelled orders: no receipt...");
{
  const { deps, fake } = await setup();
  // Cancelled while unpaid.
  const a = await startOrder(deps);
  await deps.orders.changeStatus(a.orderId, "CANCELLED", ADMIN, { note: "Customer asked to cancel" });
  assert.equal(await reasonOf(deps, a.orderId), "order_cancelled");
  // A payment captured after cancellation (flagged for refund): still no receipt.
  const late = fake.pay(a.razorpayOrderId);
  await signed(deps, paymentEvent("payment.captured", fake.payments.get(late.razorpay_payment_id)!), "evt_RCPT_C1");
  const lateOrder = (await deps.orders.get(a.orderId))!;
  assert.equal(lateOrder.orderStatus, "CANCELLED");
  assert.equal(lateOrder.paymentStatus, "PAID", "the capture is recorded…");
  assert.deepEqual(buildPaymentReceipt(lateOrder), { ok: false, reason: "order_cancelled" }, "…but a cancelled order never gets a paid receipt");
  // Paid, then cancelled by an admin: the receipt is withdrawn.
  const b = await startOrder(deps);
  const pb = fake.pay(b.razorpayOrderId);
  await verifyCheckoutPayment(deps, { orderId: b.orderId, idempotencyKey: b.key, ...pb });
  assert.equal(await reasonOf(deps, b.orderId), "RECEIPT");
  await deps.orders.changeStatus(b.orderId, "CANCELLED", ADMIN, { note: "Out of stock" });
  assert.equal(await reasonOf(deps, b.orderId), "order_cancelled");
  console.log("   ✓ cancelled orders, including payments captured after cancellation, get no receipt");
}

console.log("5. Duplicate and repeated webhooks: one stable receipt...");
{
  const { deps, fake } = await setup();
  const { key, orderId, razorpayOrderId } = await startOrder(deps);
  const p = fake.pay(razorpayOrderId);
  const payment = fake.payments.get(p.razorpay_payment_id)!;
  assert.equal((await signed(deps, paymentEvent("payment.captured", payment), "evt_RCPT_D1")).outcome, "paid");
  const first = await receiptOf(deps, orderId);
  assert.ok(first.ok);
  // The same delivery again, order.paid for the same payment, then the browser's verify: nothing changes.
  assert.equal((await signed(deps, paymentEvent("payment.captured", payment), "evt_RCPT_D1")).status, "duplicate");
  assert.equal((await signed(deps, { event: "order.paid", payload: { payment: { entity: payment }, order: { entity: { id: razorpayOrderId, status: "paid" } } } }, "evt_RCPT_D2")).outcome, "already_paid");
  assert.equal((await verifyCheckoutPayment(deps, { orderId, idempotencyKey: key, ...p })).status, "paid");
  assert.deepEqual(await receiptOf(deps, orderId), first, "identical receipt (same number, date, payment ID)");
  // A second captured payment for the same order (flagged for refund): the receipt still shows the original payment only.
  const extra = { ...payment, id: "pay_RCPTEXTRA001" };
  await signed(deps, paymentEvent("payment.captured", extra), "evt_RCPT_D3");
  assert.deepEqual((await deps.orders.get(orderId))!.extraPaymentIds, ["pay_RCPTEXTRA001"]);
  assert.deepEqual(await receiptOf(deps, orderId), first, "extra payment not added to the receipt");
  console.log("   ✓ duplicate deliveries, order.paid and late verify keep one identical receipt; extra payments excluded");
}

console.log("6. Unverified payments: no receipt...");
{
  const { deps, fake } = await setup();
  const { key, orderId, razorpayOrderId } = await startOrder(deps);
  const p = fake.pay(razorpayOrderId);
  // The browser claims success with a forged signature: rejected, no receipt.
  await assert.rejects(verifyCheckoutPayment(deps, { orderId, idempotencyKey: key, ...p, razorpay_signature: "0".repeat(64) }));
  assert.equal(await reasonOf(deps, orderId), "payment_pending");
  // A signature for another Razorpay order: rejected.
  await assert.rejects(verifyCheckoutPayment(deps, { orderId, idempotencyKey: key, ...p, razorpay_order_id: "order_RCPTOTHER01" }));
  assert.equal(await reasonOf(deps, orderId), "payment_pending");
  // An unsigned / wrongly signed webhook: rejected, no receipt.
  const raw = JSON.stringify(paymentEvent("payment.captured", fake.payments.get(p.razorpay_payment_id)!));
  await assert.rejects(handleRazorpayWebhook(deps, raw, "f".repeat(64), "evt_RCPT_U1"));
  await assert.rejects(handleRazorpayWebhook(deps, raw, null, "evt_RCPT_U2"));
  assert.equal(await reasonOf(deps, orderId), "payment_pending");
  // Captured, but for the wrong amount: never paid, no receipt.
  const m = await startOrder(deps);
  const cheap = fake.pay(m.razorpayOrderId, { amount: 100 });
  await assert.rejects(verifyCheckoutPayment(deps, { orderId: m.orderId, idempotencyKey: m.key, ...cheap }));
  assert.ok((await deps.orders.get(m.orderId))!.paymentMismatch);
  assert.equal(await reasonOf(deps, m.orderId), "payment_pending");
  // Records that look paid but lack verified Razorpay facts (e.g. hand-edited): refused.
  const paidOrder = (await deps.orders.get((await (async () => { const s = await startOrder(deps); await verifyCheckoutPayment(deps, { orderId: s.orderId, idempotencyKey: s.key, ...fake.pay(s.razorpayOrderId) }); return s; })()).orderId))!;
  assert.ok(buildPaymentReceipt(paidOrder).ok);
  const tampered: OrderItem[] = [
    { ...paidOrder, razorpayPaymentId: undefined },
    { ...paidOrder, paidAt: undefined },
    { ...paidOrder, razorpayOrderId: undefined },
    { ...paidOrder, orderStatus: "PENDING_PAYMENT" },
  ];
  for (const t of tampered) assert.deepEqual(buildPaymentReceipt(t), { ok: false, reason: "payment_unverified" });
  assert.deepEqual(buildPaymentReceipt({ ...(await deps.orders.get(orderId))!, paymentStatus: "PAID" }), { ok: false, reason: "payment_unverified" }, "PAID flag alone is not enough");
  console.log("   ✓ forged signatures, foreign orders, unsigned webhooks, amount mismatches and incomplete records get no receipt");
}

console.log("7. WhatsApp orders keep their own flow: never a Razorpay receipt...");
{
  const { deps } = await setup();
  const w = await createLegacyWhatsAppOrder(deps, { idempotencyKey: newKey(), customer: CUSTOMER, items: ITEMS }, newIp());
  assert.equal(await reasonOf(deps, w.orderId), "whatsapp_order");
  await deps.orders.changeStatus(w.orderId, "CONFIRMED", ADMIN);
  await deps.orders.recordOfflinePayment(w.orderId, { method: "UPI", reference: "UPI1234567", receivedOn: todayInIndia() }, ADMIN);
  const order = (await deps.orders.get(w.orderId))!;
  assert.equal(order.paymentStatus, "PAID", "offline payment recorded by an admin…");
  assert.deepEqual(buildPaymentReceipt(order), { ok: false, reason: "whatsapp_order" }, "…but no Razorpay receipt");
  assert.match(NO_RECEIPT_MESSAGE.whatsapp_order.body, /WhatsApp/);
  console.log("   ✓ WhatsApp enquiries and offline-paid WhatsApp orders get no Razorpay receipt");
}

console.log("8. Refunds from signed webhooks are shown, never hidden...");
{
  const { deps, fake } = await setup();
  const { orderId, razorpayOrderId, key } = await startOrder(deps);
  const p = fake.pay(razorpayOrderId);
  await verifyCheckoutPayment(deps, { orderId, idempotencyKey: key, ...p });
  const payment = fake.payments.get(p.razorpay_payment_id)!;
  const refund = (id: string, amount: number) => ({ event: "refund.processed", payload: { refund: { entity: { entity: "refund", id, payment_id: payment.id, amount, currency: "INR", status: "processed" } }, payment: { entity: payment } } });
  await signed(deps, refund("rfnd_RCPT000001", 40000), "evt_RCPT_R1");
  let r = await receiptOf(deps, orderId);
  assert.ok(r.ok && r.receipt.paymentStatus === "PARTIALLY_REFUNDED" && r.receipt.refundedPaise === 40000 && r.receipt.totalPaidPaise === 143000);
  await signed(deps, refund("rfnd_RCPT000002", 103000), "evt_RCPT_R2");
  r = await receiptOf(deps, orderId);
  assert.ok(r.ok && r.receipt.paymentStatus === "REFUNDED" && r.receipt.refundedPaise === 143000);
  console.log("   ✓ partial and full refunds marked on the receipt");
}

console.log("9. Older orders (first checkout release) and data hygiene...");
{
  const { deps, fake } = await setup();
  const { orderId, razorpayOrderId, key } = await startOrder(deps);
  const p = fake.pay(razorpayOrderId);
  await verifyCheckoutPayment(deps, { orderId, idempotencyKey: key, ...p });
  const order = (await deps.orders.get(orderId))!;
  // Stored as the first release wrote it (CAPTURED / PAID, no lifecycle attributes): still a receipt.
  const legacy: Record<string, unknown> = { ...toStoredOrder(order), orderStatus: "PAID", paymentStatus: "CAPTURED" };
  delete legacy.lifecycleStatus;
  delete legacy.lifecyclePayment;
  const fromLegacy = buildPaymentReceipt(orderItemSchema.parse(legacy));
  assert.ok(fromLegacy.ok && fromLegacy.receipt.paymentReference === p.razorpay_payment_id);
  // Legacy pending / failed / WhatsApp orders: no receipt.
  for (const [o, p2, reason] of [["PENDING", "CREATED", "payment_pending"], ["PAYMENT_FAILED", "FAILED", "payment_failed"]] as const) {
    const raw: Record<string, unknown> = { ...toStoredOrder(order), orderStatus: o, paymentStatus: p2, razorpayPaymentId: undefined, paidAt: undefined };
    delete raw.lifecycleStatus;
    delete raw.lifecyclePayment;
    assert.deepEqual(buildPaymentReceipt(orderItemSchema.parse(raw)), { ok: false, reason });
  }

  // Only customer-facing data: no hashes, keys, Razorpay order ID, stock or admin data.
  const json = JSON.stringify((await receiptOf(deps, orderId)));
  for (const secret of [order.accessHash, order.requestHash, razorpayOrderId, key, KEY_SECRET, WEBHOOK_SECRET, "stock", "accessHash", "requestHash", "paymentAttention", "recordedBy", "events"]) {
    assert.ok(!json.includes(secret), `receipt does not contain ${secret}`);
  }
  console.log("   ✓ first-release paid orders get a receipt; no hashes, keys, Razorpay order ID or internal fields");
}

console.log("10. Pages: server-verified, private, printable...");
{
  const page = read("src/app/checkout/confirmation/[orderId]/receipt/page.tsx");
  assert.ok(!/^["']use client["']/m.test(page), "receipt page is a Server Component");
  assert.match(page, /export const dynamic = "force-dynamic"/, "never cached");
  assert.match(page, /robots: \{ index: false, follow: false \}/, "not indexed");
  assert.match(page, /referrer: "no-referrer"/, "the key never leaks in a Referer header");
  assert.match(page, /orders\.getForCustomer\(orderId, k!\)/, "only the browser holding the checkout key can open it");
  assert.match(page, /buildPaymentReceipt\(order\)/, "eligibility decided on the server from the stored order");
  assert.match(page, /result\.ok \? \([\s\S]*<PaymentReceiptDocument receipt=\{result\.receipt\} \/>/, "the document renders only for an eligible receipt");
  assert.match(page, /searchParams: Promise<\{ k\?: string \}>/, "the URL carries only the checkout key…");
  assert.match(page, /const \{ k \} = await searchParams;/, "…and no payment state is read from it");

  const confirmation = read("src/app/checkout/confirmation/[orderId]/page.tsx");
  assert.match(confirmation, /buildPaymentReceipt\(order\)\.ok \? `\/checkout\/confirmation\/\$\{order\.id\}\/receipt\?k=/, "receipt link only for eligible orders");
  assert.match(confirmation, /data-receipt-link/);

  const button = read("src/components/receipt/PrintReceiptButton.tsx");
  assert.match(button, /^"use client";/);
  assert.match(button, /window\.print\(\)/);
  assert.match(button, /Print \/ Save as PDF/);

  const doc = read("src/components/receipt/PaymentReceiptDocument.tsx");
  for (const label of ["Receipt number", "Order ID", "Order date", "Payment date", "Billed to", "Razorpay payment ID", "Subtotal", "Delivery", "Total paid", "Unit price", "Qty"]) {
    assert.ok(doc.includes(label), `receipt shows "${label}"`);
  }
  assert.match(doc, /BRAND_ASSETS\.logo/, "official logo artwork");
  assert.match(doc, /not a tax invoice/, "no tax-invoice claim (no GSTIN is invented)");
  assert.ok(!/GSTIN|gst/i.test(doc.replace(/not a tax invoice/, "")), "no GST details invented");

  const css = read("src/components/receipt/receipt-print.css");
  assert.match(css, /@media print/);
  assert.match(css, /body:has\(\[data-receipt-page\]\) > :not\(#main-content\)/, "print hides the site header and footer only on receipt pages");

  const lib = read("src/lib/orders/receipt.ts");
  assert.ok(!/import .*(server-only|db\/client|razorpay-client|razorpay-config)/.test(lib), "receipt builder is pure (no I/O, no secrets)");
  console.log("   ✓ server-rendered, noindex, key-protected, printable; link only for eligible orders");
}

console.log("All payment receipt tests passed.");
