/**
 * Order management Phase B: admin order management.
 * Covers: list/search (order ID, mobile, index filters, India date range,
 * pagination, read cap), status counts, customer search and money totals,
 * return settings (versioned + audited), the admin kill switch, the shape of
 * every admin order route (auth wrapper, validated body, stale-write
 * protection, no secrets), and the sidebar active state.
 * DynamoDB is the shared in-memory fake. No network.
 */
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { isActiveAdminPath, ADMIN_NAV_GROUPS } from "../src/components/admin/admin-nav";
import { AuditService } from "../src/lib/db/audit";
import { keys } from "../src/lib/db/keys";
import { createProduct, getProductWithVariants } from "../src/lib/db/products-service";
import { Repository } from "../src/lib/db/repository";
import { auditEntrySchema } from "../src/lib/db/schemas";
import { orderAdminActionsDisabled, runOrderAction } from "../src/lib/orders/admin-api";
import { ADMIN_PAGE_SIZE, customerTotals, isOrderView, istDayEnd, istDayStart, MAX_SCAN, ORDER_VIEWS, parseOrderSearchParams, searchCustomers, searchOrders } from "../src/lib/orders/admin-queries";
import type { CheckoutDeps } from "../src/lib/orders/checkout";
import { createLegacyWhatsAppOrder } from "./helpers/legacy-whatsapp-order";
import { newOrderId, OrderRuleError, OrdersService } from "../src/lib/orders/orders-service";
import { ReturnsService } from "../src/lib/orders/returns-service";
import { ORDER_STATUSES, toStoredOrder, type OrderItem } from "../src/lib/orders/schemas";
import { InMemoryDynamoClient } from "./helpers/in-memory-dynamo";

const TABLE = "luftansa-admin-orders-test";
const ADMIN = { email: "admin@luftansa.com" };
const ASHA = { name: "Asha Rao", phone: "98765 43210", email: "asha@example.com", addressLine1: "12 MG Road, Flat 3B", city: "Kadapa", state: "Andhra Pradesh", pincode: "516001" };
const RAVI = { ...ASHA, name: "Ravi Kumar", phone: "91234 56789", email: "ravi@example.com" };

async function setup() {
  const client = new InMemoryDynamoClient();
  const repo = new Repository(client as never, TABLE);
  const audit = new AuditService(repo);
  await createProduct(repo, audit, ADMIN.email, {
    id: "black-velvet",
    name: "Black Velvet",
    status: "ACTIVE",
    variants: [{ id: "30ml", capacity: 30, unit: "ml", priceInr: 400, stockQuantity: 50 }],
  });
  const orders = new OrdersService(repo);
  const deps = { repo, orders, loadProduct: (id: string) => getProductWithVariants(repo, id), razorpay: null } as unknown as CheckoutDeps;
  let ip = 0;
  const enquiry = async (customer = ASHA) => {
    const r = await createLegacyWhatsAppOrder(deps, { idempotencyKey: `admin-test-key-${(++ip).toString().padStart(8, "0")}`, customer, items: [{ productId: "black-velvet", variantId: "30ml", quantity: 1 }] }, `203.0.113.${(ip % 250) + 1}`);
    return (await orders.get(r.orderId))!;
  };
  /** Copies an order with a new ID and creation time (to build large or dated lists quickly). */
  const clone = (base: OrderItem, createdAt: string, overrides: Partial<OrderItem> = {}) => {
    const id = newOrderId(new Date(createdAt));
    const order = { ...base, ...overrides, id, createdAt, updatedAt: createdAt, ...keys.order(id), ...keys.orderGsi1(createdAt, id) } as OrderItem;
    const status = overrides.orderStatus ?? base.orderStatus;
    client.seed(TABLE, toStoredOrder({ ...order, ...keys.orderGsi2(status, createdAt, id) } as OrderItem) as Record<string, unknown>);
    return id;
  };
  return { client, repo, orders, returns: new ReturnsService(repo, orders), enquiry, clone };
}

let passed = 0;
async function section(name: string, fn: () => Promise<void>) {
  await fn();
  passed++;
  console.log(`  ✓ ${name}`);
}

console.log("Admin order management (Phase B)");

await section("1. Search parameters are validated, never trusted", async () => {
  const p = parseOrderSearchParams({ q: "  Asha ", status: "SHIPPED", payment: "BOGUS", channel: ["whatsapp", "online"], from: "2026-13-40", to: "2026-12-05", sort: "sideways", cursor: "abc$%^" });
  assert.equal(p.q, "Asha");
  assert.equal(p.status, "SHIPPED");
  assert.equal(p.payment, undefined, "unknown payment status dropped");
  assert.equal(p.channel, "whatsapp", "first of repeated values");
  assert.equal(p.from, undefined, "invalid date dropped");
  assert.equal(p.to, "2026-12-05");
  assert.equal(p.sort, "newest");
  assert.equal(p.cursor, undefined, "cursor with unsafe characters dropped");
  assert.equal(parseOrderSearchParams({ q: "x".repeat(200) }).q, undefined, "over-long search dropped");
  assert.ok(isOrderView("failed-payments") && isOrderView("out-for-delivery") && !isOrderView("toString") && !isOrderView("__proto__"));
  assert.deepEqual([...ORDER_VIEWS.pending.statuses], ["WHATSAPP_ENQUIRY", "PENDING_PAYMENT"]);
  // India day bounds: 5 Dec IST = 4 Dec 18:30 UTC → 5 Dec 18:29:59.999 UTC.
  assert.equal(istDayStart("2026-12-05"), "2026-12-04T18:30:00.000Z");
  assert.equal(istDayEnd("2026-12-05"), "2026-12-05T18:29:59.999Z");
});

await section("2. Order ID and mobile searches find exactly the right orders", async () => {
  const ctx = await setup();
  const a1 = await ctx.enquiry(ASHA);
  const a2 = await ctx.enquiry(ASHA);
  const r1 = await ctx.enquiry(RAVI);
  const byId = await searchOrders(ctx.orders, parseOrderSearchParams({ q: r1.id.toLowerCase() }));
  assert.equal(byId.mode, "order_id");
  assert.deepEqual(byId.items.map((o) => o.id), [r1.id]);
  // ID search still honours the other filters.
  assert.equal((await searchOrders(ctx.orders, parseOrderSearchParams({ q: r1.id, status: "DELIVERED" }))).items.length, 0);
  const unknown = await searchOrders(ctx.orders, parseOrderSearchParams({ q: newOrderId() }));
  assert.equal(unknown.items.length, 0);

  for (const q of ["9876543210", "+91 98765 43210", "98765-43210"]) {
    const byPhone = await searchOrders(ctx.orders, parseOrderSearchParams({ q }));
    assert.equal(byPhone.mode, "mobile", q);
    assert.deepEqual(new Set(byPhone.items.map((o) => o.id)), new Set([a1.id, a2.id]), q);
  }
  const byName = await searchOrders(ctx.orders, parseOrderSearchParams({ q: "ravi" }));
  assert.equal(byName.mode, "index");
  assert.deepEqual(byName.items.map((o) => o.id), [r1.id]);
  assert.equal((await searchOrders(ctx.orders, parseOrderSearchParams({ q: "ASHA@EXAMPLE" }))).items.length, 2, "email, case-insensitive");
});

await section("3. Status, channel, payment and India-date filters; newest/oldest order", async () => {
  const ctx = await setup();
  const base = await ctx.enquiry();
  const d1 = ctx.clone(base, "2026-12-01T05:00:00.000Z"); // 1 Dec IST
  const d2 = ctx.clone(base, "2026-12-03T19:00:00.000Z"); // 4 Dec 00:30 IST (3 Dec in UTC)
  const d3 = ctx.clone(base, "2026-12-04T10:00:00.000Z", { orderStatus: "CONFIRMED" }); // 4 Dec IST
  const s = (raw: Record<string, string>) => searchOrders(ctx.orders, parseOrderSearchParams(raw));

  const dec4 = await s({ from: "2026-12-04", to: "2026-12-04" });
  assert.deepEqual(dec4.items.map((o) => o.id), [d3, d2], "day boundaries follow India time, newest first");
  assert.deepEqual((await s({ from: "2026-12-04", to: "2026-12-04", sort: "oldest" })).items.map((o) => o.id), [d2, d3]);
  assert.deepEqual((await s({ to: "2026-12-02" })).items.map((o) => o.id), [d1]);
  assert.deepEqual((await s({ status: "CONFIRMED" })).items.map((o) => o.id), [d3]);
  assert.deepEqual((await s({ status: "WHATSAPP_ENQUIRY", from: "2026-12-04", to: "2026-12-04" })).items.map((o) => o.id), [d2]);
  assert.equal((await s({ channel: "online" })).items.length, 0, "WhatsApp orders never appear as online");
  assert.equal((await s({ channel: "whatsapp" })).items.length, 4);
  assert.equal((await s({ payment: "PAID" })).items.length, 0, "unpaid WhatsApp orders are not paid");
  assert.equal((await s({ payment: "PENDING" })).items.length, 4);
});

await section("4. Pagination: pages of 25 with a cursor; filtered reads stop at the read cap", async () => {
  const ctx = await setup();
  const base = await ctx.enquiry();
  const start = Date.parse("2026-11-01T00:00:00.000Z");
  for (let i = 0; i < 29; i++) ctx.clone(base, new Date(start + i * 60_000).toISOString());
  const first = await searchOrders(ctx.orders, parseOrderSearchParams({}));
  assert.equal(first.items.length, ADMIN_PAGE_SIZE);
  assert.ok(first.cursor);
  const second = await searchOrders(ctx.orders, parseOrderSearchParams({ cursor: first.cursor! }));
  assert.equal(second.items.length, 30 - ADMIN_PAGE_SIZE);
  assert.equal(second.cursor, undefined);
  const all = [...first.items, ...second.items].map((o) => o.id);
  assert.equal(new Set(all).size, 30, "no order repeated or skipped across pages");
  const created = [...first.items, ...second.items].map((o) => o.createdAt);
  assert.deepEqual(created, [...created].sort().reverse(), "newest first across pages");

  // A filter that matches nothing reads everything once and says so honestly.
  const none = await searchOrders(ctx.orders, parseOrderSearchParams({ q: "no such name" }));
  assert.equal(none.items.length, 0);
  assert.equal(none.scanned, 30);
  assert.equal(none.limitReached, false);

  // Over the cap: stops at MAX_SCAN and offers to continue.
  for (let i = 0; i < MAX_SCAN; i++) ctx.clone(base, new Date(start - (i + 1) * 60_000).toISOString());
  const capped = await searchOrders(ctx.orders, parseOrderSearchParams({ q: "no such name" }));
  assert.equal(capped.scanned, MAX_SCAN);
  assert.equal(capped.limitReached, true);
  assert.ok(capped.cursor);
  const rest = await searchOrders(ctx.orders, parseOrderSearchParams({ q: "no such name", cursor: capped.cursor! }));
  assert.equal(rest.scanned, 30, "the remaining orders");
  assert.equal(rest.limitReached, false);
});

await section("5. Status counts match the orders; the list total includes orders not yet indexed", async () => {
  const ctx = await setup();
  const a = await ctx.enquiry();
  await ctx.enquiry();
  await ctx.orders.changeStatus(a.id, "CONFIRMED", ADMIN, { expectedVersion: a.version });
  const counts = await ctx.orders.countByStatus();
  assert.deepEqual(Object.keys(counts).sort(), [...ORDER_STATUSES].sort());
  assert.equal(counts.WHATSAPP_ENQUIRY, 1);
  assert.equal(counts.CONFIRMED, 1);
  assert.equal(counts.SHIPPED, 0);
  assert.equal(await ctx.orders.countAll(), 2);
  // A first-release order (no status index entry) counts in the total only: the page shows the backfill notice.
  const legacy = ctx.client.dump(TABLE).find((i) => i.pk === `ORDER#${a.id}` && i.sk === "META")!;
  const id = newOrderId();
  const old = { ...legacy };
  for (const k of ["GSI2PK", "GSI2SK", "lifecycleStatus", "lifecyclePayment", "customerId"]) delete old[k];
  ctx.client.seed(TABLE, { ...old, ...keys.order(id), id, ...keys.orderGsi1(legacy.createdAt as string, id) });
  assert.equal(await ctx.orders.countAll(), 3);
  const after = await ctx.orders.countByStatus();
  assert.equal(Object.values(after).reduce((x, y) => x + y, 0), 2);
});

await section("6. Customers: search by mobile or name; totals count only money actually received", async () => {
  const ctx = await setup();
  const a = await ctx.enquiry(ASHA);
  await ctx.enquiry(RAVI);
  const byPhone = await searchCustomers(ctx.orders, { q: "+91 98765 43210" });
  assert.deepEqual(byPhone.items.map((c) => c.name), ["Asha Rao"]);
  assert.deepEqual((await searchCustomers(ctx.orders, { q: "RAVI" })).items.map((c) => c.name), ["Ravi Kumar"]);
  assert.equal((await searchCustomers(ctx.orders, {})).items.length, 2);
  assert.equal((await searchCustomers(ctx.orders, { q: "nobody" })).items.length, 0);

  assert.deepEqual(customerTotals([a]), { onlinePaise: 0, offlinePaise: 0, paidOrders: 0 }, "an unpaid enquiry adds nothing");
  const confirmed = await ctx.orders.changeStatus(a.id, "CONFIRMED", ADMIN, { expectedVersion: a.version });
  const paid = await ctx.orders.recordOfflinePayment(a.id, { method: "UPI", receivedOn: "2026-12-05" }, ADMIN, confirmed.version);
  assert.deepEqual(customerTotals([paid]), { onlinePaise: 0, offlinePaise: paid.totalPaise, paidOrders: 1 });
  const online = { ...paid, channel: "online", offlinePayment: undefined, razorpayPaymentId: "pay_TEST00000001", paymentStatus: "PARTIALLY_REFUNDED", refundedPaise: 1000 } as OrderItem;
  assert.deepEqual(customerTotals([online]), { onlinePaise: paid.totalPaise - 1000, offlinePaise: 0, paidOrders: 1 }, "online: net of refunds");
  assert.deepEqual(customerTotals([{ ...online, paymentStatus: "PENDING" } as OrderItem]).paidOrders, 0);
});

await section("7. Return settings: validated, version-checked and audited", async () => {
  const ctx = await setup();
  assert.deepEqual(await ctx.returns.getSettings(), { customerRequestsEnabled: true, windowDays: null }, "requests allowed (approved policy); no invented return period");
  assert.equal(await ctx.returns.getSettingsVersion(), null);
  await assert.rejects(ctx.returns.saveSettings({ customerRequestsEnabled: true, windowDays: 0 }, ADMIN, null), (e: unknown) => e instanceof OrderRuleError && e.status === 400);
  const saved = await ctx.returns.saveSettings({ customerRequestsEnabled: true, windowDays: 7 }, ADMIN, null);
  assert.deepEqual(saved, { customerRequestsEnabled: true, windowDays: 7 });
  assert.equal(await ctx.returns.getSettingsVersion(), 1);
  // Someone else saved meanwhile → stale write refused.
  await assert.rejects(ctx.returns.saveSettings({ customerRequestsEnabled: false, windowDays: null }, ADMIN, null), (e: unknown) => e instanceof OrderRuleError && e.status === 409);
  await ctx.returns.saveSettings({ customerRequestsEnabled: true, windowDays: null }, ADMIN, 1);
  assert.deepEqual(await ctx.returns.getSettings(), { customerRequestsEnabled: true, windowDays: null });
  const audits = ctx.client.dump(TABLE).filter((i) => i.entityType === "AUDIT" && i.action === "settings.returns_update");
  assert.equal(audits.length, 2);
  for (const a of audits) {
    assert.ok(auditEntrySchema.safeParse(a).success);
    assert.equal(a.actorEmail, ADMIN.email);
  }
});

await section("8. Kill switch: ORDER_ADMIN_ACTIONS=off refuses every admin order change", async () => {
  assert.equal(orderAdminActionsDisabled({}), false);
  assert.equal(orderAdminActionsDisabled({ ORDER_ADMIN_ACTIONS: "" }), false);
  assert.equal(orderAdminActionsDisabled({ ORDER_ADMIN_ACTIONS: " OFF " }), true);
  assert.equal(orderAdminActionsDisabled({ ORDER_ADMIN_ACTIONS: "on" }), false);
  const before = process.env.ORDER_ADMIN_ACTIONS;
  process.env.ORDER_ADMIN_ACTIONS = "off";
  try {
    let ran = false;
    const res = await runOrderAction("test", async () => {
      ran = true;
      return {};
    });
    assert.equal(res.status, 503);
    assert.equal(ran, false, "the action never runs");
    assert.equal((await res.json()).error, "order_actions_disabled");
    assert.equal(res.headers.get("cache-control"), "no-store");
  } finally {
    if (before === undefined) delete process.env.ORDER_ADMIN_ACTIONS;
    else process.env.ORDER_ADMIN_ACTIONS = before;
  }
});

await section("9. Every admin order route: admin-only, validated, stale-safe, no secrets", async () => {
  const root = path.join(process.cwd(), "src", "app", "api", "admin");
  const routes: string[] = [];
  const walk = (dir: string) => {
    for (const name of readdirSync(dir)) {
      const full = path.join(dir, name);
      if (statSync(full).isDirectory()) walk(full);
      else if (name === "route.ts") routes.push(full);
    }
  };
  walk(path.join(root, "orders"));
  walk(path.join(root, "settings", "returns"));
  assert.equal(routes.length, 6, routes.join("\n"));
  for (const file of routes) {
    const src = readFileSync(file, "utf8");
    const rel = path.relative(process.cwd(), file);
    const handlers = src.match(/export const (GET|POST|PUT|PATCH|DELETE)\b/g) ?? [];
    assert.ok(handlers.length > 0, rel);
    assert.equal((src.match(/= withAdmin(<[^>]*>)?\(/g) ?? []).length, handlers.length, `${rel}: every handler wrapped in withAdmin`);
    assert.match(src, /runOrderAction\(/, `${rel}: kill switch + error mapping`);
    assert.match(src, /readAdminBody\(request, bodySchema\)/, `${rel}: body validated server-side`);
    assert.match(src, /runtime = "nodejs"/);
    assert.match(src, /dynamic = "force-dynamic"/);
    assert.doesNotMatch(src, /process\.env|RAZORPAY_[A-Z_]+|[A-Z_]+_SECRET/, `${rel}: no environment or secrets`);
    // Order changes carry the version the admin saw; return decisions are protected by their state (decided once: 409 already_decided).
    if (/orders\/\[orderId\]\/(status|shipment|offline-payment)/.test(rel.replaceAll("\\", "/"))) {
      assert.match(src, /expectedVersion/, `${rel}: stale-write protection`);
    }
    if (rel.replaceAll("\\", "/").includes("orders/[orderId]")) assert.match(src, /orderIdParam\(/, `${rel}: order ID validated before any read`);
  }
});

await section("10. Sidebar: order sections, customers and returns; correct active item", async () => {
  const group = ADMIN_NAV_GROUPS.find((g) => g.items.some((i) => i.href === "/admin/orders"));
  assert.ok(group, "Orders group present");
  const hrefs = group.items.map((i) => i.href);
  for (const view of Object.keys(ORDER_VIEWS).filter((v) => v !== "all")) assert.ok(hrefs.includes(`/admin/orders/view/${view}`), view);
  assert.ok(hrefs.includes("/admin/customers") && hrefs.includes("/admin/returns"));
  assert.equal(isActiveAdminPath("/admin/orders", "/admin/orders"), true);
  assert.equal(isActiveAdminPath("/admin/orders/LUF-20261205-ABCD", "/admin/orders"), true, "order details belong to All Orders");
  assert.equal(isActiveAdminPath("/admin/orders/view/shipped", "/admin/orders"), false);
  assert.equal(isActiveAdminPath("/admin/orders/view/shipped", "/admin/orders/view/shipped"), true);
  assert.equal(isActiveAdminPath("/admin/orders/view/shipped", "/admin/orders/view/delivered"), false);
  assert.equal(isActiveAdminPath("/admin/customers/IN9876543210", "/admin/customers"), true);
  assert.equal(isActiveAdminPath("/admin", "/admin/orders"), false);
});

console.log(`Admin order management: ${passed} sections passed.`);
