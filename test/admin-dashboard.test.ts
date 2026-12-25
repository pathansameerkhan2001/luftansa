/**
 * Admin Dashboard tests:
 * - Unconfigured database reports unavailable (null) instead of fabricated zeroes.
 * - Empty configured database returns genuine 0s and honest empty lists.
 * - Populated products, stock thresholds, orders (including pre-backfill GSI1-only
 *   records), deduplicated customers, and audit trail counts agree with the DB.
 * - Partial domain query failures isolate errors without wiping healthy metrics.
 * - Dashboard API & SystemStatus enforce admin auth and leak zero secrets.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { NextRequest } from "next/server";
import { InMemoryDynamoClient } from "./helpers/in-memory-dynamo";
import { DASHBOARD_LOW_STOCK_THRESHOLD, loadDashboardFromRepo } from "../src/lib/admin/dashboard";
import { getSystemStatus } from "../src/lib/admin/system-status";
import { getAuthConfig } from "../src/lib/auth/config";
import { cookieNames } from "../src/lib/auth/cookies";
import { requireAdminApi } from "../src/lib/auth/require-admin";
import { sealToken } from "../src/lib/auth/session";
import { AuditService } from "../src/lib/db/audit";
import { keys } from "../src/lib/db/keys";
import { createProduct, getProductWithVariants } from "../src/lib/db/products-service";
import { Repository } from "../src/lib/db/repository";
import type { CheckoutDeps } from "../src/lib/orders/checkout";
import { createLegacyWhatsAppOrder } from "./helpers/legacy-whatsapp-order";
import { newOrderId, OrdersService } from "../src/lib/orders/orders-service";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1")), "..");
const read = (p: string) => readFileSync(path.join(ROOT, p), "utf8");

const TABLE = "luftansa-dashboard-test";
const ADMIN_EMAIL = "admin@luftansa.local";

function withEnv<T>(patch: Record<string, string | undefined>, fn: () => T): T {
  const prev: Record<string, string | undefined> = {};
  for (const [k, v] of Object.entries(patch)) {
    prev[k] = process.env[k];
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
  try {
    return fn();
  } finally {
    for (const [k, v] of Object.entries(prev)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  }
}

async function withEnvAsync<T>(patch: Record<string, string | undefined>, fn: () => Promise<T>): Promise<T> {
  const prev: Record<string, string | undefined> = {};
  for (const [k, v] of Object.entries(patch)) {
    prev[k] = process.env[k];
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
  try {
    return await fn();
  } finally {
    for (const [k, v] of Object.entries(prev)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  }
}

console.log("--- Admin dashboard metrics, system status & auth ---");

console.log("1. Unconfigured DB never fabricates zeroes; placeholders are gone...");
{
  const status = withEnv(
    { VERCEL: undefined, VERCEL_ENV: undefined, DYNAMODB_TABLE: undefined, AWS_S3_BUCKET: undefined, RAZORPAY_KEY_ID: undefined, RAZORPAY_KEY_SECRET: undefined },
    () => getSystemStatus(),
  );
  const data = await loadDashboardFromRepo(null, status, undefined);
  assert.equal(data.databaseConfigured, false);
  assert.equal(data.databaseReachable, false);
  assert.equal(data.products.available, false);
  assert.equal(data.products.totalProducts, null);
  assert.equal(data.orders.available, false);
  assert.equal(data.orders.totalOrders, null);
  assert.equal(data.customers.available, false);
  assert.equal(data.customers.totalCustomers, null);
  assert.equal(data.recentOrders.available, false);
  assert.equal(data.recentActivity.available, false);

  const clientSrc = read("src/components/admin/AdminDashboardClient.tsx");
  const pageSrc = read("src/app/admin/(protected)/page.tsx");
  for (const stale of ["Connects in Phase", "Not yet used by admin features", "41 Scents Planned", "Today, orders arrive on WhatsApp", "Phase 1 Active"]) {
    assert.ok(!clientSrc.includes(stale) && !pageSrc.includes(stale), `Stale text removed: ${stale}`);
  }
  console.log("   ✓ null metrics when DB is missing; all placeholder copy removed");
}

console.log("2. Empty configured DB reports genuine 0s and empty lists...");
{
  const client = new InMemoryDynamoClient();
  const repo = new Repository(client as never, TABLE);
  const status = withEnv(
    {
      VERCEL: "1",
      VERCEL_ENV: "production",
      NODE_ENV: "production",
      DYNAMODB_TABLE: "luftansa-store",
      DYNAMODB_REGION: "ap-south-2",
      AWS_S3_BUCKET: "luftansa-store-assets",
      AWS_REGION: "ap-south-2",
      RAZORPAY_KEY_ID: "rzp_live_1234567890",
      RAZORPAY_KEY_SECRET: "super_secret_do_not_expose",
      RAZORPAY_WEBHOOK_SECRET: "whsec_secret_do_not_expose",
      AWS_ROLE_ARN: "arn:aws:iam::123456789012:role/vercel-oidc",
    },
    () => getSystemStatus(),
  );
  const data = await loadDashboardFromRepo(repo, status);
  assert.equal(data.databaseReachable, true);
  assert.equal(data.products.available, true);
  assert.equal(data.products.totalProducts, 0);
  assert.equal(data.products.lowStockProducts, 0);
  assert.equal(data.orders.available, true);
  assert.equal(data.orders.totalOrders, 0);
  assert.equal(data.customers.available, true);
  assert.equal(data.customers.totalCustomers, 0);
  assert.equal(data.customers.source, "profiles");
  assert.equal(data.orders.confirmedOrders, 0);
  assert.deepEqual(data.recentOrders.items, []);
  assert.deepEqual(data.recentActivity.items, []);

  // Ensure secrets never leak into SystemStatus or serialized dashboard JSON.
  const serialized = JSON.stringify(data);
  assert.ok(!serialized.includes("super_secret_do_not_expose"), "Razorpay key secret never serialized");
  assert.ok(!serialized.includes("whsec_secret_do_not_expose"), "Webhook secret never serialized");
  const dbService = data.services.find((s) => s.id === "database");
  assert.equal(dbService?.state, "operational");
  assert.ok(dbService?.detail.includes("luftansa-store"));
  const rzpService = data.services.find((s) => s.id === "payments");
  assert.equal(rzpService?.state, "operational");
  assert.ok(rzpService?.detail.includes("Live Mode") && rzpService?.detail.includes("…7890"));
  console.log("   ✓ genuine 0s cleanly separated from unavailable state; secrets redacted");
}

console.log("3. Populated store: products, stock thresholds, order lifecycle + legacy GSI1 orders, deduplicated customers & audit...");
{
  const client = new InMemoryDynamoClient();
  const repo = new Repository(client as never, TABLE);
  const audit = new AuditService(repo);
  const orders = new OrdersService(repo);

  // Active product with low stock (3 <= 5)
  await createProduct(repo, audit, ADMIN_EMAIL, {
    id: "oud-forest",
    name: "Oud Forest",
    status: "ACTIVE",
    variants: [
      { id: "30ml", capacity: 30, unit: "ml", priceInr: 400, stockQuantity: 3 },
      { id: "50ml", capacity: 50, unit: "ml", priceInr: 630, stockQuantity: 20 },
    ],
  });
  // Active product with unset stock (must NOT count as low-stock)
  await createProduct(repo, audit, ADMIN_EMAIL, {
    id: "black-velvet",
    name: "Black Velvet",
    status: "ACTIVE",
    variants: [{ id: "30ml", capacity: 30, unit: "ml", priceInr: 400 }],
  });
  // Inactive product with healthy stock
  await createProduct(repo, audit, ADMIN_EMAIL, {
    id: "draft-scent",
    name: "Draft Scent",
    status: "INACTIVE",
    variants: [{ id: "30ml", capacity: 30, unit: "ml", priceInr: 400, stockQuantity: 40 }],
  });

  const deps = { repo, orders, loadProduct: (id: string) => getProductWithVariants(repo, id), razorpay: null } as unknown as CheckoutDeps;
  const asha = {
    name: "Asha Rao",
    phone: "9876543210",
    email: "asha@example.com",
    addressLine1: "12 MG Road, Kadapa",
    city: "Kadapa",
    state: "Andhra Pradesh",
    pincode: "516001",
  };
  const ravi = { ...asha, name: "Ravi Kumar", phone: "9123456789", email: "ravi@example.com" };

  // Two WhatsApp orders for Asha (same customer phone -> still 1 customer profile)
  const o1 = await createLegacyWhatsAppOrder(deps, { idempotencyKey: "dash-key-000000000000001", customer: asha, items: [{ productId: "black-velvet", variantId: "30ml", quantity: 1 }] }, "203.0.113.1");
  await createLegacyWhatsAppOrder(deps, { idempotencyKey: "dash-key-000000000000002", customer: asha, items: [{ productId: "black-velvet", variantId: "30ml", quantity: 1 }] }, "203.0.113.2");
  // Ravi order confirmed -> processing
  const o3 = await createLegacyWhatsAppOrder(deps, { idempotencyKey: "dash-key-000000000000003", customer: ravi, items: [{ productId: "black-velvet", variantId: "30ml", quantity: 1 }] }, "203.0.113.3");
  await orders.changeStatus(o3.orderId, "CONFIRMED", { email: ADMIN_EMAIL });
  await orders.changeStatus(o3.orderId, "PROCESSING", { email: ADMIN_EMAIL });

  // Cancel o1 (1 cancelled order)
  await orders.changeStatus(o1.orderId, "CANCELLED", { email: ADMIN_EMAIL }, { note: "Customer requested cancellation" });

  // Seed one legacy pre-backfill PAID order without GSI2PK/SK (simulating early production order)
  const legacyId = newOrderId(new Date("2026-12-01T10:00:00.000Z"));
  const existingOrder = (await orders.get(o3.orderId))!;
  client.seed(TABLE, {
    ...existingOrder,
    ...keys.order(legacyId),
    ...keys.orderGsi1("2026-12-01T10:00:00.000Z", legacyId),
    id: legacyId,
    channel: "online",
    orderStatus: "PAID",
    paymentStatus: "CAPTURED",
    GSI2PK: undefined,
    GSI2SK: undefined,
    createdAt: "2026-12-01T10:00:00.000Z",
    updatedAt: "2026-12-01T10:00:00.000Z",
  });
  // A second legacy order from a customer with NO customer record (first release: no customerId stored).
  const legacy2Id = newOrderId(new Date("2026-12-01T09:00:00.000Z"));
  client.seed(TABLE, {
    ...existingOrder,
    ...keys.order(legacy2Id),
    ...keys.orderGsi1("2026-12-01T09:00:00.000Z", legacy2Id),
    id: legacy2Id,
    channel: "online",
    orderStatus: "PENDING",
    paymentStatus: "CREATED",
    customer: { ...existingOrder.customer, name: "Meera Shah", phone: "9000000001" },
    customerId: undefined,
    GSI2PK: undefined,
    GSI2SK: undefined,
    createdAt: "2026-12-01T09:00:00.000Z",
    updatedAt: "2026-12-01T09:00:00.000Z",
  });

  const status = withEnv({ DYNAMODB_TABLE: TABLE, DYNAMODB_REGION: "ap-south-2" }, () => getSystemStatus());
  const data = await loadDashboardFromRepo(repo, status, "/tmp/media");

  assert.equal(DASHBOARD_LOW_STOCK_THRESHOLD, 5);
  assert.equal(data.products.totalProducts, 3);
  assert.equal(data.products.activeProducts, 2);
  assert.equal(data.products.inactiveProducts, 1);
  assert.equal(data.products.lowStockProducts, 1, "only Oud Forest (3 <= 5) is low stock; unset stock is excluded");
  assert.deepEqual(data.products.lowStockItems.map((i) => i.id), ["oud-forest"]);

  assert.equal(data.orders.totalOrders, 5, "includes both GSI2-indexed orders and pre-backfill GSI1 orders");
  assert.equal(data.orders.countsSource, "gsi1_reconciled");
  assert.equal(data.orders.legacyUnindexedOrders, 2);
  assert.equal(data.orders.pendingOrders, 2, "1 WHATSAPP_ENQUIRY + 1 legacy PENDING (→ PENDING_PAYMENT)");
  assert.equal(data.orders.byStatus?.PENDING_PAYMENT, 1, "legacy PENDING normalizes to PENDING_PAYMENT");
  assert.equal(data.orders.confirmedOrders, 1, "legacy PAID normalizes to CONFIRMED");
  assert.equal(data.orders.processingOrders, 1);
  assert.equal(data.orders.cancelledOrders, 1);
  assert.equal(data.orders.deliveredOrders, 0);
  assert.equal(data.orders.failedPaymentOrders, 0);
  // Every status lands in exactly one bucket: the buckets sum to the total.
  const buckets = Object.values(data.orders.byStatus!).reduce((a, b) => a + b, 0);
  assert.equal(buckets, data.orders.totalOrders, "status split sums to total orders");

  // Asha (2 orders) + Ravi (1 order + 1 legacy order: same mobile, counted once) have records; Meera only a legacy order.
  assert.equal(data.customers.customerProfiles, 2, "two customer records");
  assert.equal(data.customers.fromEarlierOrders, 1, "Meera: earlier order, no record yet");
  assert.equal(data.customers.totalCustomers, 3, "unique by mobile number, never double-counted");
  assert.equal(data.customers.source, "profiles_and_orders");
  assert.equal(data.recentOrders.items.length, 5);
  assert.ok(data.recentActivity.items.length >= 6, "product creations + order status changes recorded in audit");
  assert.ok(data.recentActivity.items.some((a) => a.action === "order.status_change" && a.actorEmail === ADMIN_EMAIL));
  console.log("   ✓ products, low-stock threshold, order lifecycle, GSI1 pre-backfill reconciliation, unique customers & audit verified");
}

console.log("4. Partial failure isolates unavailable metrics without losing healthy domains...");
{
  const baseClient = new InMemoryDynamoClient();
  const baseRepo = new Repository(baseClient as never, TABLE);
  const audit = new AuditService(baseRepo);
  await createProduct(baseRepo, audit, ADMIN_EMAIL, {
    id: "oud-amber",
    name: "Oud Amber",
    status: "ACTIVE",
    variants: [{ id: "30ml", capacity: 30, unit: "ml", priceInr: 400, stockQuantity: 10 }],
  });

  // Fake a transient failure ONLY on GSI1PK = ORDERS queries.
  const failingOrdersClient = {
    async send(cmd: { input?: Record<string, unknown> }) {
      const ev = cmd.input?.ExpressionAttributeValues as Record<string, unknown> | undefined;
      if (cmd.input?.IndexName === "GSI1" && ev?.[":pk"] === "ORDERS") {
        throw new Error("Simulated DynamoDB throttling");
      }
      return baseClient.send(cmd as never);
    },
  };
  const partialRepo = new Repository(failingOrdersClient as never, TABLE);
  const data = await loadDashboardFromRepo(partialRepo, getSystemStatus());
  assert.equal(data.databaseReachable, true);
  assert.equal(data.products.available, true);
  assert.equal(data.products.totalProducts, 1);
  assert.equal(data.orders.available, false);
  assert.equal(data.orders.totalOrders, null, "errored order count is null, never 0");
  assert.equal(data.recentOrders.available, false);
  assert.equal(data.recentActivity.available, true);
  console.log("   ✓ partial failure isolates errored cards as unavailable while healthy domains stay live");
}

console.log("5. Dashboard page and API route enforce verified admin authorization...");
{
  const pageSrc = read("src/app/admin/(protected)/page.tsx");
  assert.match(pageSrc, /requireAdminPage\(\)/);

  const routeSrc = read("src/app/api/admin/dashboard/route.ts");
  assert.match(routeSrc, /withAdmin\(/);
  assert.match(routeSrc, /runtime = "nodejs"/);
  assert.match(routeSrc, /dynamic = "force-dynamic"/);

  await withEnvAsync(
    {
      COGNITO_REGION: "ap-south-2",
      COGNITO_USER_POOL_ID: "local_mock_pool",
      COGNITO_CLIENT_ID: "luftansa-local-admin",
      COGNITO_DOMAIN: "http://localhost:4010",
      COGNITO_ISSUER: "http://localhost:4010",
      AUTH_REDIRECT_URI: "http://localhost:3000/api/auth/callback",
      AUTH_LOGOUT_REDIRECT_URI: "http://localhost:3000/admin/login",
      AUTH_SECRET: "test-secret-key-with-at-least-32-characters-12345",
      ADMIN_EMAILS: ADMIN_EMAIL,
    },
    async () => {
      const anonReq = new NextRequest("http://localhost:3000/api/admin/dashboard");
      const anonRes = await requireAdminApi(anonReq);
      assert.equal(anonRes.ok, false);
      if (!anonRes.ok) assert.equal(anonRes.response.status, 401);

      const cfg = getAuthConfig();
      const forgedCookie = await sealToken(cfg, "not.a.valid.jwt", 3600);
      const forgedReq = new NextRequest("http://localhost:3000/api/admin/dashboard", {
        headers: { cookie: `${cookieNames(cfg).session}=${forgedCookie}` },
      });
      const forgedRes = await requireAdminApi(forgedReq);
      assert.equal(forgedRes.ok, false);
      if (!forgedRes.ok) assert.equal(forgedRes.response.status, 401);
    },
  );
  console.log("   ✓ unauthenticated and forged-token requests rejected with 401; requireAdminPage & withAdmin verified");
}

console.log("✓ Admin dashboard tests passed");
