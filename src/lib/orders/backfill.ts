/**
 * One-off backfill for orders written before the order-management model
 * (safe to repeat; a second run changes nothing).
 *
 * For every order (GSI1 ORDERS, no table scan):
 *   1. Stores the current model (lifecycle values next to the first-release
 *      values, see "Storage format" in ./schemas.ts), the status index
 *      (GSI2), the customer ID and the first status times. `updatedAt` is
 *      kept (a migration is not a business update); `version` is incremented
 *      with a version check, so an order changing at the same moment is
 *      skipped and reported instead of overwritten.
 *   2. Creates the customer's order pointer if missing.
 * Then rebuilds each customer summary from all of that customer's orders.
 *
 * Dry run (apply: false) performs reads only and reports what would change.
 */
import { ENTITY, keys } from "../db/keys";
import { ConflictError, type Repository } from "../db/repository";
import { baseItemSchema } from "../db/schemas";
import {
  customerOrderItemSchema,
  customerProfileItemSchema,
  orderItemSchema,
  orderWriteSchema,
  toStoredOrder,
  type CustomerProfileItem,
  type OrderItem,
} from "./schemas";

const storedOrderSchema = baseItemSchema.loose();

export interface BackfillReport {
  apply: boolean;
  ordersScanned: number;
  ordersToUpdate: string[];
  pointersToCreate: number;
  customersToCreate: number;
  customersToUpdate: number;
  /** Orders that could not be read or changed meanwhile (re-run to retry). */
  problems: string[];
}

/** Stored attributes the backfill derives; an order needs rewriting when any stored value differs. */
const DERIVED = ["lifecycleStatus", "lifecyclePayment", "orderStatus", "paymentStatus", "GSI2PK", "GSI2SK", "customerId"] as const;

export async function backfillOrders(repo: Repository, options: { apply: boolean }): Promise<BackfillReport> {
  const report: BackfillReport = { apply: options.apply, ordersScanned: 0, ordersToUpdate: [], pointersToCreate: 0, customersToCreate: 0, customersToUpdate: 0, problems: [] };
  const byCustomer = new Map<string, OrderItem[]>();

  let cursor: string | undefined;
  do {
    const page = await repo.queryIndex("GSI1", "GSI1PK", "ORDERS", storedOrderSchema, { sortKeyName: "GSI1SK", sortKeyPrefix: "CREATED#", limit: 100, cursor });
    cursor = page.cursor;
    for (const raw of page.items as Record<string, unknown>[]) {
      report.ordersScanned++;
      const parsed = orderItemSchema.safeParse(raw);
      if (!parsed.success) {
        report.problems.push(`${String(raw.pk)}: cannot be read (${parsed.error.issues[0]?.path.join(".")}: ${parsed.error.issues[0]?.message})`);
        continue;
      }
      let order = parsed.data;
      const target = toStoredOrder(order);
      const stale = DERIVED.some((f) => raw[f] !== target[f]) || raw.statusTimes === undefined;
      if (stale) {
        report.ordersToUpdate.push(order.id);
        if (options.apply) {
          const next = orderItemSchema.parse({ ...order, version: order.version + 1 });
          try {
            await repo.transactWrite([{ type: "put", item: next, schema: orderWriteSchema, condition: "exists_version", expectedVersion: order.version }]);
            order = next;
          } catch (e) {
            if (!(e instanceof ConflictError)) throw e;
            report.problems.push(`${order.id}: changed during the backfill (it is up to date already, or re-run)`);
          }
        }
      }

      const pointerKey = keys.customerOrder(order.customerId, order.createdAt, order.id);
      if (!(await repo.get(pointerKey, customerOrderItemSchema))) {
        report.pointersToCreate++;
        if (options.apply) {
          try {
            await repo.create(
              { ...pointerKey, entityType: ENTITY.customerOrder, createdAt: order.createdAt, updatedAt: order.createdAt, version: 1, customerId: order.customerId, orderId: order.id, channel: order.channel },
              customerOrderItemSchema,
            );
          } catch (e) {
            if (!(e instanceof ConflictError)) throw e; // created meanwhile by a concurrent run
          }
        }
      }
      byCustomer.set(order.customerId, [...(byCustomer.get(order.customerId) ?? []), order]);
    }
  } while (cursor);

  for (const [customerId, orders] of byCustomer) {
    const sorted = [...orders].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    const first = sorted[0];
    const last = sorted[sorted.length - 1];
    const existing = await repo.get(keys.customer(customerId), customerProfileItemSchema);
    const summary = {
      phone: last.customer.phone,
      name: last.customer.name,
      email: last.customer.email,
      firstOrderAt: first.createdAt,
      lastOrderAt: last.createdAt,
      lastOrderId: last.id,
      orderCount: sorted.length,
    };
    if (existing && (Object.keys(summary) as (keyof typeof summary)[]).every((k) => existing[k] === summary[k])) continue;
    if (existing) report.customersToUpdate++;
    else report.customersToCreate++;
    if (!options.apply) continue;

    const now = new Date().toISOString();
    const profile: CustomerProfileItem = customerProfileItemSchema.parse({
      ...keys.customer(customerId),
      ...keys.customerGsi1(summary.lastOrderAt, customerId),
      entityType: ENTITY.customer,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
      version: (existing?.version ?? 0) + 1,
      id: customerId,
      ...summary,
    });
    try {
      await repo.transactWrite([
        existing
          ? { type: "put", item: profile, schema: customerProfileItemSchema, condition: "exists_version", expectedVersion: existing.version }
          : { type: "put", item: profile, schema: customerProfileItemSchema, condition: "not_exists" },
      ]);
    } catch (e) {
      if (!(e instanceof ConflictError)) throw e;
      report.problems.push(`${customerId}: customer changed during the backfill (re-run)`);
    }
  }
  return report;
}
