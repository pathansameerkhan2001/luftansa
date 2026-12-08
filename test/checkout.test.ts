/**
 * Razorpay checkout, WhatsApp orders and webhook tests (Test Mode logic only:
 * Razorpay is replaced by an in-memory fake, DynamoDB by the shared fake).
 */
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { AuditService } from "../src/lib/db/audit";
import { keys } from "../src/lib/db/keys";
import { createProduct, getProductWithVariants, updateProduct } from "../src/lib/db/products-service";
import { Repository } from "../src/lib/db/repository";
import { productVariantItemSchema } from "../src/lib/db/schemas";
import {
  CheckoutError,
  createWhatsAppEnquiry,
  handleRazorpayWebhook,
  quoteCart,
  recordCheckoutEvent,
  startOnlineCheckout,
  verifyCheckoutPayment,
  type CheckoutDeps,
} from "../src/lib/orders/checkout";
import { OrdersService, sha256Hex } from "../src/lib/orders/orders-service";
import { priceCart } from "../src/lib/orders/pricing";
import { takeRateLimit } from "../src/lib/orders/rate-limit";
import { customerSchema, DELIVERY_FEE_PAISE } from "../src/lib/orders/schemas";
import { createRazorpayApi, gatewayFailure, RazorpayApiError, type RazorpayApi, type RazorpayPayment } from "../src/lib/payments/razorpay-client";
import { describeRazorpayConfig, readRazorpayConfig } from "../src/lib/payments/razorpay-config";
import { paymentSignature, verifyPaymentSignature, verifyWebhookSignature, webhookSignature } from "../src/lib/payments/razorpay-signature";
import { InMemoryDynamoClient } from "./helpers/in-memory-dynamo";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (f: string) => readFileSync(path.join(root, f), "utf8");

// Test-only values (not real credentials).
const KEY_ID = "rzp_test_TESTKEY0000001";
const KEY_SECRET = "test_key_secret_for_unit_tests_only";
const WEBHOOK_SECRET = "test_webhook_secret_for_unit_tests";
const TABLE = "luftansa-test";

const CUSTOMER = {
  name: "Asha Rao",
  phone: "+91 98765 43210",
  email: "Asha@Example.com",
  addressLine1: "12 MG Road, Flat 3B",
  addressLine2: "Near City Park",
  city: "Kadapa",
  state: "Andhra Pradesh",
  pincode: "516001",
};

/** In-memory Razorpay: orders and payments, with call logging. */
class FakeRazorpay implements RazorpayApi {
  orders = new Map<string, { id: string; amount: number; currency: string; receipt?: string; status: string }>();
  payments = new Map<string, RazorpayPayment>();
  calls: string[] = [];
  private n = 0;
  async createOrder(input: { amount: number; currency: string; receipt: string }) {
    this.calls.push(`createOrder:${input.amount}`);
    const id = `order_TEST${String(++this.n).padStart(8, "0")}`;
    const order = { id, amount: input.amount, currency: input.currency, receipt: input.receipt, status: "created" };
    this.orders.set(id, order);
    return order;
  }
  async fetchPayment(id: string) {
    this.calls.push(`fetchPayment:${id}`);
    const p = this.payments.get(id);
    if (!p) throw new Error("not found");
    return { ...p };
  }
  async capturePayment(id: string, amount: number) {
    this.calls.push(`capture:${id}:${amount}`);
    const p = this.payments.get(id)!;
    if (p.status !== "authorized" || p.amount !== amount) throw new Error("cannot capture");
    p.status = "captured";
    return { ...p };
  }
  /** Simulates the shopper paying in the Checkout window. */
  pay(orderId: string, opts: { amount?: number; status?: string; id?: string } = {}) {
    const order = this.orders.get(orderId)!;
    const id = opts.id ?? `pay_TEST${String(++this.n).padStart(8, "0")}`;
    this.payments.set(id, { id, order_id: orderId, amount: opts.amount ?? order.amount, currency: "INR", status: opts.status ?? "captured", method: "upi" });
    return { razorpay_order_id: orderId, razorpay_payment_id: id, razorpay_signature: paymentSignature(orderId, id, KEY_SECRET) };
  }
}

async function setup(options: { razorpay?: boolean; webhookSecret?: boolean } = {}) {
  const client = new InMemoryDynamoClient();
  const repo = new Repository(client as never, TABLE);
  const audit = new AuditService(repo);
  await createProduct(repo, audit, "admin@luftansa.com", {
    id: "black-velvet",
    name: "Black Velvet",
    status: "ACTIVE",
    variants: [
      { id: "30ml", capacity: 30, unit: "ml", priceInr: 400, stockQuantity: 5 },
      { id: "50ml", capacity: 50, unit: "ml", priceInr: 630 },
      { id: "100ml", capacity: 100, unit: "ml", priceInr: 1000, status: "INACTIVE" },
    ],
  });
  await createProduct(repo, audit, "admin@luftansa.com", {
    id: "black-velvet-roll-on",
    name: "Black Velvet",
    productTypeId: "roll-on",
    productTypeName: "Roll-On",
    category: "Roll-On",
    status: "ACTIVE",
    variants: [{ id: "8ml", capacity: 8, unit: "ml", priceInr: 199, stockQuantity: 0 }],
  });
  await createProduct(repo, audit, "admin@luftansa.com", {
    id: "retired-scent",
    name: "Retired Scent",
    status: "INACTIVE",
    variants: [{ id: "30ml", capacity: 30, unit: "ml", priceInr: 400 }],
  });
  const fake = new FakeRazorpay();
  const stockChanges: string[][] = [];
  const deps: CheckoutDeps = {
    repo,
    orders: new OrdersService(repo, { onStockChanged: (ids) => stockChanges.push(ids) }),
    loadProduct: (id) => getProductWithVariants(repo, id),
    razorpay:
      options.razorpay === false
        ? null
        : { config: { keyId: KEY_ID, keySecret: KEY_SECRET, webhookSecret: options.webhookSecret === false ? undefined : WEBHOOK_SECRET, mode: "test" }, api: fake },
  };
  const stockOf = async (productId: string, variantId: string) =>
    (await repo.get({ pk: keys.product(productId).pk, sk: `VARIANT#${variantId}` }, productVariantItemSchema))?.stockQuantity;
  return { client, repo, audit, fake, deps, stockChanges, stockOf };
}

let seq = 0;
const newKey = () => `test-key-${Date.now().toString(36)}-${(++seq).toString().padStart(6, "0")}`;
let ipSeq = 0;
const newIp = () => `203.0.113.${++ipSeq}`;

async function rejectsWith(p: Promise<unknown>, status: number, code: string) {
  await assert.rejects(p, (e: unknown) => {
    assert.ok(e instanceof CheckoutError, `expected CheckoutError, got ${String(e)}`);
    assert.equal(e.status, status, `status for ${code}`);
    assert.equal(e.code, code);
    return true;
  });
}

const webhookBody = (event: string, payment: RazorpayPayment) =>
  JSON.stringify({ entity: "event", event, contains: ["payment"], payload: { payment: { entity: { entity: "payment", ...payment } } }, created_at: 1764900000 });

console.log("--- Checkout & Razorpay tests ---");

console.log("1. Signatures (checkout + webhook, constant-time)...");
{
  const sig = paymentSignature("order_ABC12345", "pay_XYZ98765", KEY_SECRET);
  assert.ok(verifyPaymentSignature({ razorpayOrderId: "order_ABC12345", razorpayPaymentId: "pay_XYZ98765", signature: sig, keySecret: KEY_SECRET }));
  assert.ok(verifyPaymentSignature({ razorpayOrderId: "order_ABC12345", razorpayPaymentId: "pay_XYZ98765", signature: sig.toUpperCase(), keySecret: KEY_SECRET }), "hex case-insensitive");
  assert.ok(!verifyPaymentSignature({ razorpayOrderId: "order_OTHER1234", razorpayPaymentId: "pay_XYZ98765", signature: sig, keySecret: KEY_SECRET }), "other order");
  assert.ok(!verifyPaymentSignature({ razorpayOrderId: "order_ABC12345", razorpayPaymentId: "pay_XYZ98765", signature: sig, keySecret: "wrong" }), "wrong secret");
  assert.ok(!verifyPaymentSignature({ razorpayOrderId: "order_ABC12345", razorpayPaymentId: "pay_XYZ98765", signature: sig.slice(0, 63), keySecret: KEY_SECRET }), "short");
  assert.ok(!verifyPaymentSignature({ razorpayOrderId: "order_ABC12345", razorpayPaymentId: "pay_XYZ98765", signature: "", keySecret: KEY_SECRET }), "empty");
  const body = '{"event":"payment.captured"}';
  assert.ok(verifyWebhookSignature(body, webhookSignature(body, WEBHOOK_SECRET), WEBHOOK_SECRET));
  assert.ok(!verifyWebhookSignature(body + " ", webhookSignature(body, WEBHOOK_SECRET), WEBHOOK_SECRET), "raw body must match exactly");
  assert.ok(!verifyWebhookSignature(body, null, WEBHOOK_SECRET));
  assert.ok(!verifyWebhookSignature(body, webhookSignature(body, WEBHOOK_SECRET), ""));
  console.log("   ✓ valid accepted; tampered order/secret/body/length rejected");
}

console.log("2. Razorpay configuration: Test anywhere, Live in Production only, secret-free diagnostics...");
{
  const PROD = { VERCEL: "1", NODE_ENV: "production", VERCEL_ENV: "production" };
  const PREVIEW = { VERCEL: "1", NODE_ENV: "production", VERCEL_ENV: "preview" };
  const LIVE_ID = "rzp_live_LIVEKEY0000001";
  const LIVE_SECRET = "live_key_secret_for_unit_tests_only";
  const keys = (id: string, secret: string, extra: Record<string, string> = {}) => ({ RAZORPAY_KEY_ID: id, RAZORPAY_KEY_SECRET: secret, ...extra });

  const missing = readRazorpayConfig({});
  assert.ok(!missing.ok && missing.problems.includes("RAZORPAY_KEY_ID is not set") && missing.problems.includes("RAZORPAY_KEY_SECRET is not set"), "every problem reported at once");

  // Test keys: everywhere.
  for (const [where, env] of [["local", {}], ["preview", PREVIEW], ["production", PROD]] as const) {
    const r = readRazorpayConfig({ ...env, ...keys(KEY_ID, KEY_SECRET, { RAZORPAY_WEBHOOK_SECRET: WEBHOOK_SECRET, NEXT_PUBLIC_RAZORPAY_KEY_ID: KEY_ID }) });
    assert.ok(r.ok && r.config.mode === "test" && r.config.webhookSecret === WEBHOOK_SECRET, `test keys accepted (${where})`);
    assert.equal(r.diagnostics.deployment, where);
  }

  // Live keys: Production only.
  const live = readRazorpayConfig({ ...PROD, ...keys(LIVE_ID, LIVE_SECRET, { RAZORPAY_WEBHOOK_SECRET: WEBHOOK_SECRET, NEXT_PUBLIC_RAZORPAY_KEY_ID: LIVE_ID }) });
  assert.ok(live.ok && live.config.mode === "live" && live.config.keyId === LIVE_ID, "live keys accepted in Production");
  for (const [where, env] of [["preview", PREVIEW], ["local", {}]] as const) {
    const r = readRazorpayConfig({ ...env, ...keys(LIVE_ID, LIVE_SECRET) });
    assert.ok(!r.ok && r.problem.includes(`only allowed in the Production deployment (this is ${where})`), `live keys refused (${where})`);
  }
  // The old opt-in neither enables Live outside Production nor is required in Production.
  assert.ok(!readRazorpayConfig({ ...PREVIEW, ...keys(LIVE_ID, LIVE_SECRET), RAZORPAY_ALLOW_LIVE_MODE: "true" }).ok, "old switch cannot enable Live in Preview");
  const withOld = readRazorpayConfig({ ...PROD, ...keys(LIVE_ID, LIVE_SECRET), RAZORPAY_ALLOW_LIVE_MODE: "true" });
  assert.ok(withOld.ok && withOld.diagnostics.notes.some((n) => n.includes("no longer used")));

  // Mixed / mismatched / malformed configuration.
  const mixed = readRazorpayConfig({ ...PROD, ...keys(KEY_ID, KEY_SECRET, { NEXT_PUBLIC_RAZORPAY_KEY_ID: LIVE_ID }) });
  assert.ok(!mixed.ok && /Test and Live keys mixed/.test(mixed.problem), "test server key + live public key refused");
  const mixed2 = readRazorpayConfig({ ...PROD, ...keys(LIVE_ID, LIVE_SECRET, { NEXT_PUBLIC_RAZORPAY_KEY_ID: KEY_ID }) });
  assert.ok(!mixed2.ok && /Test and Live keys mixed/.test(mixed2.problem), "live server key + test public key refused");
  const other = readRazorpayConfig(keys(KEY_ID, KEY_SECRET, { NEXT_PUBLIC_RAZORPAY_KEY_ID: "rzp_test_OTHERKEY0001" }));
  assert.ok(!other.ok && other.diagnostics.publicKeyId === "mismatch", "public key ID must match");
  assert.ok(!readRazorpayConfig(keys("nonsense", KEY_SECRET)).ok, "malformed key ID");
  assert.ok(!readRazorpayConfig(keys(KEY_ID, "abc def")).ok, "secret with a space");
  assert.ok(!readRazorpayConfig(keys(KEY_ID, "abc\ndef")).ok, "secret with a line break");
  assert.ok(!readRazorpayConfig(keys(KEY_ID, KEY_ID)).ok, "key ID pasted as the secret");
  assert.equal(readRazorpayConfig(keys(KEY_ID, `  ${KEY_SECRET}\n`)).ok, true, "surrounding whitespace trimmed");

  // Missing webhook secret: payments still work, noted in diagnostics.
  const noHook = readRazorpayConfig({ ...PROD, ...keys(LIVE_ID, LIVE_SECRET) });
  assert.ok(noHook.ok && noHook.diagnostics.webhookSecret === "missing" && noHook.diagnostics.notes.some((n) => n.includes("RAZORPAY_WEBHOOK_SECRET is not set")));

  // Diagnostics never contain a secret.
  const lines = [live, noHook, mixed, other, readRazorpayConfig({ ...PREVIEW, ...keys(LIVE_ID, LIVE_SECRET, { RAZORPAY_WEBHOOK_SECRET: WEBHOOK_SECRET }) })].map(describeRazorpayConfig);
  for (const line of lines) {
    for (const secret of [LIVE_SECRET, KEY_SECRET, WEBHOOK_SECRET]) assert.ok(!line.includes(secret), `no secret in: ${line}`);
  }
  assert.match(lines[0], /^\[payments\] Razorpay LIVE mode enabled \(deployment: production, key ID: live …0001, key secret: set, webhook secret: set, public key ID: matches\)/);
  assert.match(lines[4], /^\[payments\] Online payment disabled: Live Razorpay keys are only allowed in the Production deployment/);
  console.log("   ✓ Test keys everywhere; Live only in Production; mixed/mismatched/malformed refused; diagnostics name problems without secrets");
}

console.log("2b. Razorpay API errors: 502 with a named cause, never a secret...");
{
  const LIVE_ID = "rzp_live_LIVEKEY0000001";
  const LIVE_SECRET = "live_key_secret_for_unit_tests_only";
  const unauthorized = async () =>
    new Response(JSON.stringify({ error: { code: "BAD_REQUEST_ERROR", description: "Authentication failed" } }), { status: 401, headers: { "Content-Type": "application/json" } });
  const api = createRazorpayApi({ keyId: LIVE_ID, keySecret: LIVE_SECRET }, unauthorized);
  let caught: unknown;
  try {
    await api.createOrder({ amount: 44900, currency: "INR", receipt: "LF20261205-TEST000001" });
  } catch (e) {
    caught = e;
  }
  assert.ok(caught instanceof RazorpayApiError && caught.status === 401 && caught.mode === "live");
  const failure = gatewayFailure(caught);
  assert.ok(failure && failure.status === 502 && failure.code === "payment_gateway_error");
  assert.match(failure.log, /rejected the API credentials \(401, live mode\)/);
  assert.match(failure.message, /You have not been charged/);
  for (const text of [failure.log, failure.message, String((caught as Error).message)]) assert.ok(!text.includes(LIVE_SECRET), "no secret in errors or logs");

  const offline = createRazorpayApi({ keyId: KEY_ID, keySecret: KEY_SECRET }, async () => {
    throw new TypeError("fetch failed");
  });
  const net = await offline.fetchPayment("pay_TEST00000001").catch((e: unknown) => e);
  assert.match(gatewayFailure(net)!.log, /Razorpay API unreachable \(test mode\)/);
  assert.equal(gatewayFailure(new Error("other")), null, "other errors are not gateway failures");
  assert.equal(gatewayFailure(new CheckoutError(400, "x", "y")), null);
  console.log("   ✓ rejected credentials and network failures named in logs (mode, no secrets); shopper sees a 502 'not charged' message");
}

console.log("3. Customer validation...");
{
  const c = customerSchema.parse(CUSTOMER);
  assert.equal(c.phone, "9876543210", "+91 prefix and spaces removed");
  assert.equal(c.email, "asha@example.com");
  assert.equal(customerSchema.parse({ ...CUSTOMER, phone: "09876543210" }).phone, "9876543210");
  assert.equal(customerSchema.safeParse({ ...CUSTOMER, phone: "12345" }).success, false);
  assert.equal(customerSchema.safeParse({ ...CUSTOMER, phone: "5876543210" }).success, false, "must start 6-9");
  assert.equal(customerSchema.safeParse({ ...CUSTOMER, pincode: "016001" }).success, false);
  assert.equal(customerSchema.safeParse({ ...CUSTOMER, state: "Atlantis" }).success, false);
  assert.equal(customerSchema.safeParse({ ...CUSTOMER, email: "not-an-email" }).success, false);
  assert.equal(customerSchema.parse({ ...CUSTOMER, name: "  Asha\n\tRao  " }).name, "Asha Rao", "control characters / newlines collapsed");
  console.log("   ✓ phone, PIN, state, email and single-line text rules");
}

console.log("4. Server-side pricing (trusted catalogue prices, stock, availability)...");
{
  const { deps } = await setup();
  const priced = await priceCart(
    [
      { productId: "black-velvet", variantId: "30ml", quantity: 2 },
      { productId: "black-velvet", variantId: "50ml", quantity: 1 },
      { productId: "black-velvet", variantId: "30ml", quantity: 1 },
    ],
    deps.loadProduct,
  );
  assert.deepEqual(priced.issues, []);
  assert.equal(priced.lines.length, 2, "duplicate lines merged");
  assert.equal(priced.lines[0].quantity, 3);
  assert.equal(priced.subtotalPaise, 3 * 40000 + 63000);
  assert.equal(priced.deliveryPaise, 0, "free delivery");
  assert.equal(DELIVERY_FEE_PAISE, 0);
  assert.equal(priced.totalPaise, priced.subtotalPaise);
  assert.equal(priced.lines[0].sizeLabel, "30 ml");

  const bad = await priceCart(
    [
      { productId: "black-velvet", variantId: "30ml", quantity: 6 },
      { productId: "black-velvet", variantId: "100ml", quantity: 1 },
      { productId: "black-velvet-roll-on", variantId: "8ml", quantity: 1 },
      { productId: "retired-scent", variantId: "30ml", quantity: 1 },
      { productId: "no-such-product", variantId: "30ml", quantity: 1 },
      { productId: "black-velvet", variantId: "999ml", quantity: 1 },
    ],
    deps.loadProduct,
  );
  assert.deepEqual(
    bad.issues.map((i) => i.code),
    ["insufficient_stock", "size_unavailable", "out_of_stock", "product_unavailable", "product_unavailable", "size_unavailable"],
  );
  assert.equal(bad.issues[0].available, 5);
  assert.equal(bad.lines.length, 0);

  // A browser-supplied price or amount is ignored entirely.
  const quote = await quoteCart(deps, { items: [{ productId: "black-velvet", variantId: "50ml", quantity: 2, priceInr: 1, amount: 1 }], amount: 1 });
  assert.equal(quote.totalInr, 1260);
  assert.equal(quote.lines[0].productName, "Black Velvet");
  const rollOn = await priceCart([{ productId: "black-velvet-roll-on", variantId: "8ml", quantity: 1 }], async (id) => {
    const p = await deps.loadProduct(id);
    return p && { ...p, variants: p.variants.map((v) => ({ ...v, stockQuantity: 3 })) };
  });
  assert.equal(rollOn.lines[0].productName, "Black Velvet Roll-On", "customer-facing name");
  assert.equal(rollOn.lines[0].productType, "Roll-On");
  await assert.rejects(quoteCart(deps, { items: [{ productId: "black-velvet", variantId: "30ml", quantity: 11 }] }), CheckoutError, "quantity > 10 rejected");
  await assert.rejects(quoteCart(deps, { items: [] }), CheckoutError, "empty bag rejected");
  console.log("   ✓ catalogue prices × quantities; inactive/out-of-stock/unknown refused; browser amounts ignored");
}

console.log("5. Order creation: server amount, idempotency, no duplicates...");
{
  const { deps, fake, client } = await setup();
  const key = newKey();
  const items = [{ productId: "black-velvet", variantId: "30ml", quantity: 2, priceInr: 1 }];
  const r1 = await startOnlineCheckout(deps, { idempotencyKey: key, customer: CUSTOMER, items, amount: 100 }, newIp());
  assert.equal(r1.status, "pending");
  if (r1.status !== "pending") throw new Error("unreachable");
  assert.equal(r1.amountPaise, 80000, "₹400 × 2 from the catalogue, not the browser's ₹1");
  assert.deepEqual(fake.calls, ["createOrder:80000"]);
  assert.equal(r1.keyId, KEY_ID);
  assert.equal(r1.prefill.contact, "+919876543210");
  assert.match(r1.orderId, /^LF\d{8}-[A-Z0-9]{10}$/);
  assert.ok(!JSON.stringify(r1).includes(KEY_SECRET), "the key secret never reaches the browser");

  const order = await deps.orders.get(r1.orderId);
  assert.equal(order?.orderStatus, "PENDING_PAYMENT");
  assert.equal(order?.paymentStatus, "PENDING");
  assert.equal(order?.razorpayOrderId, r1.razorpayOrderId);
  assert.equal(order?.accessHash, sha256Hex(key));
  assert.ok(!JSON.stringify(client.dump(TABLE)).includes(key), "the raw checkout key is never stored");

  // Double click / retry with the same key: same order, no second Razorpay order.
  const r2 = await startOnlineCheckout(deps, { idempotencyKey: key, customer: CUSTOMER, items }, newIp());
  assert.equal(r2.orderId, r1.orderId);
  assert.equal(r2.status === "pending" && r2.razorpayOrderId, r1.razorpayOrderId);
  assert.equal(fake.calls.filter((c) => c.startsWith("createOrder")).length, 1);
  const orders = client.dump(TABLE).filter((i) => i.entityType === "ORDER");
  assert.equal(orders.length, 1, "exactly one order stored");

  // Concurrent duplicates: still one order.
  const key2 = newKey();
  const both = await Promise.all([
    startOnlineCheckout(deps, { idempotencyKey: key2, customer: CUSTOMER, items }, newIp()),
    startOnlineCheckout(deps, { idempotencyKey: key2, customer: CUSTOMER, items }, newIp()),
  ]);
  assert.equal(both[0].orderId, both[1].orderId, "concurrent submissions share one order");

  // Same key, different cart: refused.
  await rejectsWith(startOnlineCheckout(deps, { idempotencyKey: key, customer: CUSTOMER, items: [{ productId: "black-velvet", variantId: "50ml", quantity: 1 }] }, newIp()), 409, "checkout_key_reused");
  // Unavailable stock: refused before any order exists.
  await rejectsWith(startOnlineCheckout(deps, { idempotencyKey: newKey(), customer: CUSTOMER, items: [{ productId: "black-velvet", variantId: "30ml", quantity: 6 }] }, newIp()), 409, "cart_changed");
  await rejectsWith(startOnlineCheckout(deps, { idempotencyKey: newKey(), customer: { ...CUSTOMER, pincode: "12" }, items }, newIp()), 400, "invalid_request");

  const off = await setup({ razorpay: false });
  await rejectsWith(startOnlineCheckout(off.deps, { idempotencyKey: newKey(), customer: CUSTOMER, items }, newIp()), 503, "payments_unavailable");
  console.log("   ✓ amount from catalogue; retries/concurrency reuse one order; changed or invalid requests refused");
}

console.log("6. Payment verification: signature + captured status required...");
{
  const { deps, fake, stockOf, stockChanges } = await setup();
  const key = newKey();
  const started = await startOnlineCheckout(deps, { idempotencyKey: key, customer: CUSTOMER, items: [{ productId: "black-velvet", variantId: "30ml", quantity: 2 }] }, newIp());
  if (started.status !== "pending") throw new Error("unreachable");
  const { orderId, razorpayOrderId } = started;

  // Invalid signature: rejected, order stays pending.
  const paid = fake.pay(razorpayOrderId);
  await rejectsWith(verifyCheckoutPayment(deps, { orderId, idempotencyKey: key, ...paid, razorpay_signature: "0".repeat(64) }), 400, "invalid_signature");
  assert.equal((await deps.orders.get(orderId))?.orderStatus, "PENDING_PAYMENT", "not paid on a bad signature");
  // A signature for another Razorpay order (browser-swapped order ID): rejected.
  await rejectsWith(verifyCheckoutPayment(deps, { orderId, idempotencyKey: key, ...paid, razorpay_order_id: "order_TESTOTHER001" }), 400, "order_mismatch");
  // Wrong checkout key: the order is not found for this browser.
  await rejectsWith(verifyCheckoutPayment(deps, { orderId, idempotencyKey: newKey(), ...paid }), 404, "order_not_found");

  // Valid signature, but Razorpay says the payment is not captured yet: not paid.
  const created = fake.pay(razorpayOrderId, { status: "created" });
  assert.equal((await verifyCheckoutPayment(deps, { orderId, idempotencyKey: key, ...created })).status, "pending");
  assert.equal((await deps.orders.get(orderId))?.orderStatus, "PENDING_PAYMENT", "frontend success alone never marks paid");

  // Valid signature + captured payment: paid, stock reduced once.
  assert.equal(await stockOf("black-velvet", "30ml"), 5);
  const result = await verifyCheckoutPayment(deps, { orderId, idempotencyKey: key, ...paid });
  assert.equal(result.status, "paid");
  const order = await deps.orders.get(orderId);
  assert.equal(order?.orderStatus, "CONFIRMED", "a verified payment confirms the order");
  assert.equal(order?.paymentStatus, "PAID");
  assert.equal(order?.razorpayPaymentId, paid.razorpay_payment_id);
  assert.equal(order?.paymentMethod, "upi");
  assert.equal(await stockOf("black-velvet", "30ml"), 3, "stock 5 − 2");
  assert.deepEqual(stockChanges, [["black-velvet"]], "storefront refreshed after the stock change");

  // Verifying again (refresh / double callback): idempotent, stock unchanged.
  assert.equal((await verifyCheckoutPayment(deps, { orderId, idempotencyKey: key, ...paid })).status, "paid");
  assert.equal(await stockOf("black-velvet", "30ml"), 3);
  // A new checkout attempt with the same key after payment: no second charge.
  const again = await startOnlineCheckout(deps, { idempotencyKey: key, customer: CUSTOMER, items: [{ productId: "black-velvet", variantId: "30ml", quantity: 2 }] }, newIp());
  assert.deepEqual(again, { status: "paid", orderId });

  // Authorized (automatic capture off): captured for the stored amount, then paid.
  const k2 = newKey();
  const s2 = await startOnlineCheckout(deps, { idempotencyKey: k2, customer: CUSTOMER, items: [{ productId: "black-velvet", variantId: "50ml", quantity: 1 }] }, newIp());
  if (s2.status !== "pending") throw new Error("unreachable");
  const auth = fake.pay(s2.razorpayOrderId, { status: "authorized" });
  assert.equal((await verifyCheckoutPayment(deps, { orderId: s2.orderId, idempotencyKey: k2, ...auth })).status, "paid");
  assert.ok(fake.calls.includes(`capture:${auth.razorpay_payment_id}:63000`));

  // Amount mismatch (captured for less): never paid, flagged for review.
  const k3 = newKey();
  const s3 = await startOnlineCheckout(deps, { idempotencyKey: k3, customer: CUSTOMER, items: [{ productId: "black-velvet", variantId: "50ml", quantity: 2 }] }, newIp());
  if (s3.status !== "pending") throw new Error("unreachable");
  const cheap = fake.pay(s3.razorpayOrderId, { amount: 100 });
  await rejectsWith(verifyCheckoutPayment(deps, { orderId: s3.orderId, idempotencyKey: k3, ...cheap }), 409, "payment_mismatch");
  const flagged = await deps.orders.get(s3.orderId);
  assert.equal(flagged?.orderStatus, "PENDING_PAYMENT");
  assert.match(flagged?.paymentMismatch ?? "", /amount 100 does not match 126000/);

  // Failed payment.
  const k4 = newKey();
  const s4 = await startOnlineCheckout(deps, { idempotencyKey: k4, customer: CUSTOMER, items: [{ productId: "black-velvet", variantId: "50ml", quantity: 1 }] }, newIp());
  if (s4.status !== "pending") throw new Error("unreachable");
  const failed = fake.pay(s4.razorpayOrderId, { status: "failed" });
  assert.equal((await verifyCheckoutPayment(deps, { orderId: s4.orderId, idempotencyKey: k4, ...failed })).status, "failed");
  assert.equal((await deps.orders.get(s4.orderId))?.orderStatus, "PAYMENT_FAILED");
  console.log("   ✓ bad/foreign signatures rejected; only captured + matching payments mark paid; stock reduced once");
}

console.log("7. Checkout dismissed / failed in the browser...");
{
  const { deps, fake } = await setup();
  const key = newKey();
  const s = await startOnlineCheckout(deps, { idempotencyKey: key, customer: CUSTOMER, items: [{ productId: "black-velvet", variantId: "50ml", quantity: 1 }] }, newIp());
  if (s.status !== "pending") throw new Error("unreachable");
  assert.deepEqual(await recordCheckoutEvent(deps, { orderId: s.orderId, idempotencyKey: key, kind: "dismissed" }), { orderStatus: "PENDING_PAYMENT" });
  assert.equal((await deps.orders.history(s.orderId)).at(-1)?.action, "checkout_dismissed");
  const fr = await recordCheckoutEvent(deps, { orderId: s.orderId, idempotencyKey: key, kind: "failed", error: { code: "BAD_REQUEST_ERROR", description: "Payment declined by bank", reason: "payment_failed" } });
  assert.equal(fr.orderStatus, "PAYMENT_FAILED");
  assert.equal((await deps.orders.get(s.orderId))?.lastPaymentError?.description, "Payment declined by bank");
  // Retry in the same window succeeds: failed → paid is allowed.
  const ok = fake.pay(s.razorpayOrderId);
  assert.equal((await verifyCheckoutPayment(deps, { orderId: s.orderId, idempotencyKey: key, ...ok })).status, "paid");
  // A late browser "failed" report never downgrades a paid order.
  assert.equal((await recordCheckoutEvent(deps, { orderId: s.orderId, idempotencyKey: key, kind: "failed" })).orderStatus, "CONFIRMED");
  await rejectsWith(recordCheckoutEvent(deps, { orderId: s.orderId, idempotencyKey: newKey(), kind: "failed" }), 404, "order_not_found");
  console.log("   ✓ dismissal logged without status change; failure recorded; paid never downgraded");
}

console.log("8. Webhooks: signature, events, duplicates...");
{
  const { deps, fake, stockOf } = await setup();
  const key = newKey();
  const s = await startOnlineCheckout(deps, { idempotencyKey: key, customer: CUSTOMER, items: [{ productId: "black-velvet", variantId: "30ml", quantity: 1 }] }, newIp());
  if (s.status !== "pending") throw new Error("unreachable");
  const p = fake.pay(s.razorpayOrderId);
  const payment = fake.payments.get(p.razorpay_payment_id)!;
  const body = webhookBody("payment.captured", payment);
  const sig = webhookSignature(body, WEBHOOK_SECRET);

  await rejectsWith(handleRazorpayWebhook(deps, body, "f".repeat(64), "evt_TEST0001"), 400, "invalid_signature");
  await rejectsWith(handleRazorpayWebhook(deps, body.replace("captured", "captured "), sig, "evt_TEST0001"), 400, "invalid_signature");
  assert.equal((await deps.orders.get(s.orderId))?.orderStatus, "PENDING_PAYMENT", "unsigned events change nothing");

  const r1 = await handleRazorpayWebhook(deps, body, sig, "evt_TEST0001");
  assert.deepEqual(r1, { status: "processed", outcome: "paid" });
  assert.equal((await deps.orders.get(s.orderId))?.orderStatus, "CONFIRMED", "paid without the browser (closed tab)");
  assert.equal(await stockOf("black-velvet", "30ml"), 4);

  // The same delivery again: duplicate, no change.
  assert.equal((await handleRazorpayWebhook(deps, body, sig, "evt_TEST0001")).status, "duplicate");
  // order.paid for the same payment (different event): idempotent, stock unchanged.
  const orderPaid = JSON.stringify({ event: "order.paid", payload: { payment: { entity: payment }, order: { entity: { id: s.razorpayOrderId, status: "paid" } } } });
  assert.equal((await handleRazorpayWebhook(deps, orderPaid, webhookSignature(orderPaid, WEBHOOK_SECRET), "evt_TEST0002")).outcome, "already_paid");
  // The browser verify arriving after the webhook: still paid, stock unchanged.
  assert.equal((await verifyCheckoutPayment(deps, { orderId: s.orderId, idempotencyKey: key, ...p })).status, "paid");
  assert.equal(await stockOf("black-velvet", "30ml"), 4, "stock reduced exactly once");
  // A late payment.failed never downgrades.
  const failBody = webhookBody("payment.failed", { ...payment, id: "pay_TESTLATEFAIL1", status: "failed", error_description: "late" });
  await handleRazorpayWebhook(deps, failBody, webhookSignature(failBody, WEBHOOK_SECRET), "evt_TEST0003");
  assert.equal((await deps.orders.get(s.orderId))?.orderStatus, "CONFIRMED");
  assert.equal((await deps.orders.get(s.orderId))?.paymentStatus, "PAID");
  // A late authorization for an already paid order is NOT captured (no double charge).
  const authBody = webhookBody("payment.authorized", { ...payment, id: "pay_TESTLATEAUTH1", status: "authorized" });
  fake.payments.set("pay_TESTLATEAUTH1", { ...payment, id: "pay_TESTLATEAUTH1", status: "authorized" });
  await handleRazorpayWebhook(deps, authBody, webhookSignature(authBody, WEBHOOK_SECRET), "evt_TEST0004");
  assert.ok(!fake.calls.some((c) => c.startsWith("capture:pay_TESTLATEAUTH1")), "never captured");
  // A second captured payment on the same order is flagged for refund.
  const extraBody = webhookBody("payment.captured", { ...payment, id: "pay_TESTEXTRA0001" });
  await handleRazorpayWebhook(deps, extraBody, webhookSignature(extraBody, WEBHOOK_SECRET), "evt_TEST0005");
  assert.deepEqual((await deps.orders.get(s.orderId))?.extraPaymentIds, ["pay_TESTEXTRA0001"]);

  // payment.failed on a pending order.
  const k2 = newKey();
  const s2 = await startOnlineCheckout(deps, { idempotencyKey: k2, customer: CUSTOMER, items: [{ productId: "black-velvet", variantId: "50ml", quantity: 1 }] }, newIp());
  if (s2.status !== "pending") throw new Error("unreachable");
  const f2 = webhookBody("payment.failed", { id: "pay_TESTFAIL00001", order_id: s2.razorpayOrderId, amount: 63000, currency: "INR", status: "failed", error_code: "BAD_REQUEST_ERROR", error_description: "Card declined" });
  assert.equal((await handleRazorpayWebhook(deps, f2, webhookSignature(f2, WEBHOOK_SECRET), "evt_TEST0006")).outcome, "payment_failed");
  assert.equal((await deps.orders.get(s2.orderId))?.orderStatus, "PAYMENT_FAILED");

  // Unknown order / irrelevant event: acknowledged, ignored.
  const unknown = webhookBody("payment.captured", { ...payment, id: "pay_TESTUNKNOWN1", order_id: "order_TESTNOTOURS1" });
  assert.equal((await handleRazorpayWebhook(deps, unknown, webhookSignature(unknown, WEBHOOK_SECRET), "evt_TEST0007")).outcome, "order_not_found");
  const refund = JSON.stringify({ event: "refund.created", payload: {} });
  assert.equal((await handleRazorpayWebhook(deps, refund, webhookSignature(refund, WEBHOOK_SECRET), "evt_TEST0008")).status, "ignored");
  // Without an event ID header the body hash identifies the delivery.
  const noId = webhookBody("payment.captured", payment);
  assert.equal((await handleRazorpayWebhook(deps, noId, webhookSignature(noId, WEBHOOK_SECRET), null)).status, "processed");
  assert.equal((await handleRazorpayWebhook(deps, noId, webhookSignature(noId, WEBHOOK_SECRET), null)).status, "duplicate");

  const noSecret = await setup({ webhookSecret: false });
  await rejectsWith(handleRazorpayWebhook(noSecret.deps, body, sig, "evt_TEST0001"), 503, "webhook_not_configured");
  console.log("   ✓ invalid signatures rejected; captured/order.paid/failed handled; duplicates and replays idempotent");
}

console.log("9. Order on WhatsApp: saved separately, never paid...");
{
  const { deps, repo } = await setup();
  const key = newKey();
  const ip = newIp();
  const r = await createWhatsAppEnquiry(
    deps,
    { idempotencyKey: key, customer: CUSTOMER, items: [{ productId: "black-velvet", variantId: "30ml", quantity: 2 }, { productId: "black-velvet", variantId: "50ml", quantity: 1, priceInr: 1 }] },
    ip,
  );
  const order = await deps.orders.get(r.orderId);
  assert.equal(order?.channel, "whatsapp");
  assert.equal(order?.orderStatus, "WHATSAPP_ENQUIRY");
  assert.equal(order?.paymentStatus, "PENDING", "WhatsApp orders are not paid online");
  assert.equal(order?.razorpayOrderId, undefined);
  for (const text of [`Order reference: ${r.orderId}`, "Black Velvet – 30 ml × 2 = ₹800", "Black Velvet – 50 ml × 1 = ₹630", "Delivery: Free", "Total: ₹1,430", "Asha Rao", "Mobile: 9876543210", "12 MG Road, Flat 3B", "Kadapa, Andhra Pradesh – 516001", "Not paid online"]) {
    assert.ok(r.message.includes(text), `message contains "${text}"`);
  }
  assert.ok(r.whatsappUrl.startsWith("https://wa.me/918074790546?text="), "store number from configuration");
  assert.equal(decodeURIComponent(r.whatsappUrl.split("?text=")[1]), r.message);

  // Never paid automatically, even by a (forged-looking) captured payment.
  const attempt = await deps.orders.markPaid(r.orderId, { id: "pay_TESTWA000001", order_id: "order_TESTWA00001", amount: order!.totalPaise, currency: "INR", status: "captured" }, "webhook");
  assert.equal(attempt.outcome, "rejected");
  assert.equal((await deps.orders.get(r.orderId))?.orderStatus, "WHATSAPP_ENQUIRY");
  // Same key: the same enquiry (no duplicates).
  const again = await createWhatsAppEnquiry(deps, { idempotencyKey: key, customer: CUSTOMER, items: [{ productId: "black-velvet", variantId: "30ml", quantity: 2 }, { productId: "black-velvet", variantId: "50ml", quantity: 1 }] }, newIp());
  assert.equal(again.orderId, r.orderId);
  // Per-IP rate limit: 5 enquiries per 10 minutes.
  const spamIp = newIp();
  for (let i = 0; i < 5; i++) await createWhatsAppEnquiry(deps, { idempotencyKey: newKey(), customer: CUSTOMER, items: [{ productId: "black-velvet", variantId: "50ml", quantity: 1 }] }, spamIp);
  await rejectsWith(createWhatsAppEnquiry(deps, { idempotencyKey: newKey(), customer: CUSTOMER, items: [{ productId: "black-velvet", variantId: "50ml", quantity: 1 }] }, spamIp), 429, "rate_limited");
  assert.ok(await takeRateLimit(repo, { scope: "whatsapp", limit: 5, windowSeconds: 600 }, newIp()), "other visitors unaffected");
  // Window expiry.
  const later = new Date(Date.now() + 11 * 60 * 1000);
  assert.ok(await takeRateLimit(repo, { scope: "whatsapp", limit: 5, windowSeconds: 600 }, spamIp, later), "next window allowed");
  // Works without Razorpay configured.
  const off = await setup({ razorpay: false });
  assert.ok((await createWhatsAppEnquiry(off.deps, { idempotencyKey: newKey(), customer: CUSTOMER, items: [{ productId: "black-velvet", variantId: "50ml", quantity: 1 }] }, newIp())).orderId);
  console.log("   ✓ WhatsApp enquiry stored as WHATSAPP_ENQUIRY with full details; never paid; idempotent; rate limited");
}

console.log("10. Admin listing, customer access, stock edge cases...");
{
  const { deps, fake, repo, audit } = await setup();
  const keysUsed: string[] = [];
  for (let i = 0; i < 3; i++) {
    const k = newKey();
    keysUsed.push(k);
    await startOnlineCheckout(deps, { idempotencyKey: k, customer: CUSTOMER, items: [{ productId: "black-velvet", variantId: "50ml", quantity: 1 }] }, newIp());
  }
  const listed = await deps.orders.listRecent({ limit: 25 });
  assert.equal(listed.items.length, 3);
  assert.ok(listed.items.every((o) => o.GSI1PK === "ORDERS" && o.GSI1SK.startsWith("CREATED#")));
  const first = listed.items[0];
  assert.equal(await deps.orders.getForCustomer(first.id, newKey()), null, "another browser's key cannot read the order");

  // Paid after stock ran short in the meantime: paid (money taken) and flagged, stock never negative.
  const k = newKey();
  const s = await startOnlineCheckout(deps, { idempotencyKey: k, customer: CUSTOMER, items: [{ productId: "black-velvet", variantId: "30ml", quantity: 4 }] }, newIp());
  if (s.status !== "pending") throw new Error("unreachable");
  const current = await getProductWithVariants(repo, "black-velvet");
  await updateProduct(repo, audit, "admin@luftansa.com", "black-velvet", {
    version: current!.product.version,
    variants: current!.variants.map((v) => ({ id: v.id, capacity: v.capacity, unit: v.unit, priceInr: v.priceInr, stockQuantity: v.id === "30ml" ? 1 : v.stockQuantity ?? null, status: v.status })),
  });
  const p = fake.pay(s.razorpayOrderId);
  assert.equal((await verifyCheckoutPayment(deps, { orderId: s.orderId, idempotencyKey: k, ...p })).status, "paid");
  const o = await deps.orders.get(s.orderId);
  assert.match(o?.stockIssue ?? "", /Stock was short/);
  const after = await getProductWithVariants(repo, "black-velvet");
  assert.equal(after!.variants.find((v) => v.id === "30ml")!.stockQuantity, 0);
  console.log("   ✓ newest-first listing on GSI1; key-gated access; oversell flagged, stock floored at 0");
}

console.log("11. Wiring: routes, raw-body webhook, no secrets in browser code, cart & header...");
{
  for (const route of ["quote", "orders", "verify", "payment-event", "whatsapp"]) {
    const f = `src/app/api/checkout/${route}/route.ts`;
    assert.ok(existsSync(path.join(root, f)), f);
    assert.match(read(f), /readSameOriginJson\(request\)/, `${f}: same-origin JSON only`);
  }
  const hook = read("src/app/api/webhooks/razorpay/route.ts");
  assert.match(hook, /await request\.text\(\)/, "webhook verifies the raw body");
  assert.doesNotMatch(hook, /request\.json\(\)/);
  assert.match(hook, /x-razorpay-signature/);

  const clientFiles = [
    "src/lib/cart/checkout-client.ts",
    "src/lib/cart/cart-store.ts",
    "src/components/checkout/CheckoutView.tsx",
    "src/components/checkout/ConfirmationRefresher.tsx",
    "src/components/cart/CartView.tsx",
    "src/components/cart/CartBridge.tsx",
    "src/components/cart/CartCountBadge.tsx",
    "src/components/product/ProductPurchase.tsx",
  ];
  for (const f of clientFiles) {
    const src = read(f);
    assert.doesNotMatch(src, /RAZORPAY_KEY_SECRET|RAZORPAY_WEBHOOK_SECRET|keySecret|webhookSecret/, `${f}: no secrets in browser code`);
    assert.doesNotMatch(src, /^import (?!type )[^;]*from "@\/lib\/orders\/(server|orders-service|checkout|rate-limit)"/m, `${f}: no server modules`);
  }
  assert.match(read("src/lib/orders/server.ts"), /^import "server-only";/);
  assert.match(read("src/lib/cart/checkout-client.ts"), /^import type \{ Quote, StartCheckoutResult, VerifyResult \} from "@\/lib\/orders\/checkout";/m, "type-only import");
  assert.doesNotMatch(read(".env.example"), /rzp_(test|live)_[A-Za-z0-9]{8,}|^RAZORPAY_(KEY|WEBHOOK)_SECRET=.+$/m, ".env.example holds no real keys");

  assert.match(read("src/components/header/nav-config.ts"), /export const SHOW_CART_ICON = true;/);
  assert.match(read("src/components/header/UtilityNav.tsx"), /<CartCountBadge \/>/);
  assert.match(read("src/app/layout.tsx"), /<CartBridge \/>/);
  const pdp = read("src/components/product/ProductPurchase.tsx");
  assert.match(pdp, /dispatchAddToCart\(\{/, "Add to bag dispatches the existing cart event");
  assert.match(pdp, /data-whatsapp-order/, "Order on WhatsApp kept on the product page");
  const checkout = read("src/components/checkout/CheckoutView.tsx");
  assert.match(checkout, /if \(busy\.current\) return;/, "repeated submissions blocked");
  assert.match(checkout, /ondismiss/);
  assert.match(checkout, /rzp\.on\("payment\.failed"/);
  assert.match(checkout, /method: "upi"/);
  assert.match(checkout, /method: "card"/);
  assert.match(checkout, /method: "netbanking"/);
  assert.doesNotMatch(read("src/app/admin/(protected)/orders/page.tsx"), /AdminPlaceholder/, "Admin Orders is a real page");
  console.log("   ✓ routes, raw-body webhook, browser code free of secrets, bag icon, product page and checkout wiring");
}

console.log("12. Best Sellers showcase: Checkout (buy now) through the existing bag and /checkout...");
{
  // In-memory browser storage for the bag (src/lib/cart/cart-store.ts).
  const store = new Map<string, string>();
  const g = globalThis as unknown as { window?: unknown };
  const hadWindow = "window" in g;
  g.window = {
    localStorage: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) },
    addEventListener() {},
    removeEventListener() {},
  };
  try {
    const { cart } = await import("../src/lib/cart/cart-store");
    cart.clear();
    const line = { productId: "daily-rizz", variantId: "50ml", name: "Daily Rizz", sizeLabel: "50 ml", priceInr: 630, maxQuantity: 10 };
    cart.add({ productId: "black-velvet", variantId: "30ml", name: "Black Velvet", sizeLabel: "30 ml", priceInr: 400, quantity: 2 });
    cart.put({ ...line, quantity: 1 });
    cart.put({ ...line, quantity: 1 });
    assert.deepEqual(
      cart.lines().map((l) => `${l.productId}/${l.variantId}×${l.quantity}@${l.priceInr}`),
      ["black-velvet/30ml×2@400", "daily-rizz/50ml×1@630"],
      "buy now sets exactly the chosen size and quantity (never doubled) and keeps the rest of the bag",
    );
    cart.put({ ...line, variantId: "100ml", sizeLabel: "100 ml", priceInr: 1000, quantity: 1 });
    assert.equal(cart.lines().find((l) => l.variantId === "100ml")?.priceInr, 1000, "a different size is its own line");
    assert.deepEqual(JSON.parse(store.get("luftansa:cart:v1") ?? "[]").length, 3, "saved in the browser (survives a refresh)");
    cart.put({ ...line, quantity: 5, maxQuantity: 2 });
    assert.equal(cart.lines().find((l) => l.variantId === "50ml")?.quantity, 2, "stock limit respected");
    cart.clear();
  } finally {
    if (!hadWindow) delete g.window;
  }

  const best = read("src/components/bestsellers/BestSellersShowcase.tsx");
  assert.match(best, /cart\.put\(\{\s*productId: item\.slug,\s*variantId: selected\.id,\s*name: item\.name,\s*sizeLabel: selected\.label,\s*priceInr: selected\.priceInr,\s*quantity: 1,/, "selected product, size and price go to the bag");
  assert.match(best, /router\.push\("\/checkout"\)/, "then to the existing checkout");
  assert.match(best, /data-best-seller-checkout/, "Checkout button");
  assert.doesNotMatch(best, /Order on WhatsApp|whatsAppOrderHref|data-whatsapp-order/, "WhatsApp is no longer the showcase's order button");
  assert.match(best, /Out of stock in \{selected\.label\}/, "sold-out sizes cannot be checked out");
  console.log("   ✓ exact size and quantity in the bag, rest of the bag kept, saved, stock limit, /checkout, no WhatsApp order button");
}

console.log("All checkout & Razorpay tests passed.");
