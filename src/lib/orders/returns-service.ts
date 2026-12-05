/**
 * Return requests (from the customer, via the tracking page) and refund
 * requests (recorded by an admin). Stored in the order's partition
 * (ORDER#<id> / RETURN#<rid>) and listed on GSI1 (RETURNS).
 *
 * - Every request needs an admin decision; nothing is refunded here. Refunds
 *   are issued in the Razorpay Dashboard and reach the order through the
 *   signed refund webhooks (OrdersService.recordRefund).
 * - The business has not set a return period: it is a setting
 *   (SETTINGS / RETURNS, windowDays), with no automatic limit until set.
 * - A new request is written in one transaction with a version-checked write
 *   of its order and a history entry, so two simultaneous requests for the
 *   same order cannot both pass the "one open request" check.
 */
import { ENTITY, keys, SK_PREFIX } from "../db/keys";
import { AuditService } from "../db/audit";
import { ConflictError, type Repository } from "../db/repository";
import { auditEntrySchema } from "../db/schemas";
import { OrderRuleError, randomCode, type AdminActor, type OrdersService } from "./orders-service";
import {
  customerReturnInputSchema,
  isPaidLike,
  refundRequestInputSchema,
  returnRequestItemSchema,
  returnSettingsItemSchema,
  returnSettingsSchema,
  type CustomerReturnInput,
  type OrderItem,
  type RefundRequestInput,
  type ReturnRequestItem,
  type ReturnSettings,
} from "./schemas";

const OPEN: readonly ReturnRequestItem["status"][] = ["REQUESTED", "APPROVED"];
const MAX_REQUESTS_PER_ORDER = 10;
const DAY_MS = 24 * 3600 * 1000;

export function newReturnId(now: Date = new Date()): string {
  return `RR${now.toISOString().slice(0, 10).replace(/-/g, "")}-${randomCode(8)}`;
}

function fieldErrors(error: { issues: { path: PropertyKey[]; message: string }[] }): Record<string, string> {
  const out: Record<string, string> = {};
  for (const i of error.issues) {
    const path = i.path.map(String).join(".");
    if (!(path in out)) out[path] = i.message;
  }
  return out;
}

/**
 * Why the customer may not request a return for this order now, or null.
 * Pure: used by the tracking page to decide whether to offer the form.
 */
export function customerReturnProblem(order: OrderItem, existing: readonly ReturnRequestItem[], settings: ReturnSettings, now: Date): string | null {
  if (!settings.customerRequestsEnabled) return "Return requests are not available online. Please contact us.";
  if (order.orderStatus !== "DELIVERED") return "A return can be requested once the order is delivered.";
  if (existing.some((r) => OPEN.includes(r.status))) return "A return request for this order is already being reviewed.";
  if (existing.length >= MAX_REQUESTS_PER_ORDER) return "Please contact us about this order.";
  const deliveredAt = order.statusTimes.DELIVERED;
  if (settings.windowDays !== null && deliveredAt && now.getTime() - Date.parse(deliveredAt) > settings.windowDays * DAY_MS) {
    return `Returns can be requested within ${settings.windowDays} days of delivery. Please contact us.`;
  }
  return null;
}

export class ReturnsService {
  constructor(
    private readonly repo: Repository,
    private readonly orders: OrdersService,
  ) {}

  async getSettings(): Promise<ReturnSettings> {
    const stored = await this.repo.get(keys.settings("RETURNS"), returnSettingsItemSchema);
    return stored ? returnSettingsSchema.parse(stored) : returnSettingsSchema.parse({});
  }

  /** Saves the return settings (admin), with its audit entry in the same transaction. */
  async saveSettings(input: unknown, actor: AdminActor, expectedVersion: number | null): Promise<ReturnSettings> {
    const parsed = returnSettingsSchema.safeParse(input);
    if (!parsed.success) throw new OrderRuleError(400, "invalid_settings", "Please check the return settings.", { fieldErrors: fieldErrors(parsed.error) });
    const existing = await this.repo.get(keys.settings("RETURNS"), returnSettingsItemSchema);
    if ((existing?.version ?? null) !== expectedVersion) {
      throw new OrderRuleError(409, "settings_changed", "The return settings were changed by someone else. Reload and try again.");
    }
    const now = new Date().toISOString();
    const item = returnSettingsItemSchema.parse({
      ...keys.settings("RETURNS"),
      entityType: ENTITY.returnSettings,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
      version: (existing?.version ?? 0) + 1,
      ...parsed.data,
    });
    const summary = `Customer return requests ${item.customerRequestsEnabled ? "on" : "off"}; return period ${item.windowDays === null ? "not set" : `${item.windowDays} days`}`;
    try {
      await this.repo.transactWrite([
        existing
          ? { type: "put", item, schema: returnSettingsItemSchema, condition: "exists_version", expectedVersion: existing.version }
          : { type: "put", item, schema: returnSettingsItemSchema, condition: "not_exists" },
        { type: "put", item: new AuditService(this.repo).buildEntry({ actorEmail: actor.email, action: "settings.returns_update", targetType: "settings", targetId: "RETURNS", summary }), schema: auditEntrySchema, condition: "not_exists" },
      ]);
    } catch (e) {
      if (e instanceof ConflictError) throw new OrderRuleError(409, "settings_changed", "The return settings were changed by someone else. Reload and try again.");
      throw e;
    }
    return returnSettingsSchema.parse(item);
  }

  /** Stored settings item version (null when never saved), for the settings form. */
  async getSettingsVersion(): Promise<number | null> {
    return (await this.repo.get(keys.settings("RETURNS"), returnSettingsItemSchema))?.version ?? null;
  }

  async listForOrder(orderId: string): Promise<ReturnRequestItem[]> {
    const { items } = await this.repo.query(keys.order(orderId).pk, returnRequestItemSchema, { skPrefix: SK_PREFIX.returnRequest, limit: 100 });
    return items.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  }

  /** All requests, newest first (Admin → Returns), via GSI1. */
  async list(options: { limit?: number; cursor?: string } = {}): Promise<{ items: ReturnRequestItem[]; cursor?: string }> {
    return this.repo.queryIndex("GSI1", "GSI1PK", "RETURNS", returnRequestItemSchema, {
      sortKeyName: "GSI1SK",
      sortKeyPrefix: "REQUESTED#",
      limit: options.limit ?? 25,
      cursor: options.cursor,
      scanIndexForward: false,
    });
  }

  /**
   * A customer's return request. The caller must already have verified that
   * the customer owns the order (tracking page: order ID + mobile number).
   */
  async requestReturn(orderId: string, input: CustomerReturnInput): Promise<ReturnRequestItem> {
    const parsed = customerReturnInputSchema.safeParse(input);
    if (!parsed.success) throw new OrderRuleError(400, "invalid_request", "Please check the highlighted details.", { fieldErrors: fieldErrors(parsed.error) });
    const { reason, items } = parsed.data;
    const settings = await this.getSettings();
    let created: ReturnRequestItem | undefined;

    await this.orders.change(orderId, async (order, now) => {
      const problem = customerReturnProblem(order, await this.listForOrder(orderId), settings, new Date(now));
      if (problem) throw new OrderRuleError(409, "return_not_allowed", problem);
      for (const r of items) {
        const line = order.items.find((l) => l.productId === r.productId && l.variantId === r.variantId);
        if (!line || r.quantity > line.quantity) throw new OrderRuleError(400, "invalid_request", "Please select items and quantities from this order.");
      }
      created = this.item(order, now, { type: "RETURN", status: "REQUESTED", reason, items, requestedVia: "tracking" });
      return {
        order,
        history: [{ source: "tracking", action: "return_requested", detail: `${created.id}: ${reason}` }],
        ops: [{ type: "put", item: created, schema: returnRequestItemSchema, condition: "not_exists" }],
      };
    });
    return created!;
  }

  /**
   * An admin-recorded refund request (e.g. a cancelled paid order). It is
   * recorded as approved: the admin then issues the refund in the Razorpay
   * Dashboard, and the refund webhook updates the order's payment status.
   */
  async recordRefundRequest(orderId: string, input: RefundRequestInput, actor: AdminActor): Promise<ReturnRequestItem> {
    const parsed = refundRequestInputSchema.safeParse(input);
    if (!parsed.success) throw new OrderRuleError(400, "invalid_request", "Please check the refund details.", { fieldErrors: fieldErrors(parsed.error) });
    const { reason, amountPaise } = parsed.data;
    let created: ReturnRequestItem | undefined;

    await this.orders.change(orderId, (order, now) => {
      if (order.channel !== "online" || !isPaidLike(order.paymentStatus)) {
        throw new OrderRuleError(409, "not_refundable", "Refund requests can be recorded for paid online orders only.");
      }
      const refundable = order.totalPaise - order.refundedPaise;
      if (amountPaise > refundable) {
        throw new OrderRuleError(400, "amount_too_high", `The refundable amount is ₹${refundable / 100}.`, { fieldErrors: { amountPaise: "More than the refundable amount" } });
      }
      created = this.item(order, now, {
        type: "REFUND",
        status: "APPROVED",
        reason,
        items: [],
        refundAmountPaise: amountPaise,
        requestedVia: "admin",
        requestedBy: actor.email,
        decision: { by: actor.email, at: now },
      });
      return {
        order,
        history: [{ source: "admin", actor: actor.email, action: "refund_requested", detail: `${created.id}: ₹${amountPaise / 100} · ${reason}` }],
        ops: [{ type: "put", item: created, schema: returnRequestItemSchema, condition: "not_exists" }],
        audit: { actorEmail: actor.email, action: "order.refund_request", summary: `${order.id}: ₹${amountPaise / 100} (${reason})` },
      };
    });
    return created!;
  }

  /** Admin decision on a customer's return request (REQUESTED only). */
  async decide(
    orderId: string,
    returnId: string,
    decision: "APPROVED" | "REJECTED",
    actor: AdminActor,
    input: { note?: string; refundAmountPaise?: number } = {},
  ): Promise<ReturnRequestItem> {
    const note = input.note?.replace(/\s+/g, " ").trim().slice(0, 500) || undefined;
    if (decision === "REJECTED" && !note) throw new OrderRuleError(400, "reason_required", "Enter the reason for rejecting the request.");
    return this.update(orderId, returnId, actor, (request, order, now) => {
      if (request.status !== "REQUESTED") throw new OrderRuleError(409, "already_decided", "This request has already been decided.");
      let refundAmountPaise: number | undefined;
      if (decision === "APPROVED" && input.refundAmountPaise !== undefined) {
        const refundable = order.totalPaise - order.refundedPaise;
        if (!Number.isInteger(input.refundAmountPaise) || input.refundAmountPaise < 0 || input.refundAmountPaise > refundable) {
          throw new OrderRuleError(400, "amount_too_high", `The refundable amount is ₹${refundable / 100}.`);
        }
        refundAmountPaise = input.refundAmountPaise;
      }
      return {
        next: { ...request, status: decision, decision: { by: actor.email, at: now, ...(note ? { note } : {}) }, ...(refundAmountPaise !== undefined ? { refundAmountPaise } : {}) },
        action: decision === "APPROVED" ? "return_approved" : "return_rejected",
        detail: `${request.id}${note ? `: ${note}` : ""}`,
      };
    });
  }

  /** Marks an approved request done (goods received / refund issued). */
  async complete(orderId: string, returnId: string, actor: AdminActor, note?: string): Promise<ReturnRequestItem> {
    const clean = note?.replace(/\s+/g, " ").trim().slice(0, 300) || undefined;
    return this.update(orderId, returnId, actor, (request, _order, now) => {
      if (request.status !== "APPROVED") throw new OrderRuleError(409, "not_approved", "Only an approved request can be completed.");
      return { next: { ...request, status: "COMPLETED", completedAt: now }, action: "return_completed", detail: `${request.id}${clean ? `: ${clean}` : ""}` };
    });
  }

  /* ------------------------------------------------------------------------ */

  private item(order: OrderItem, now: string, fields: Omit<ReturnRequestItem, "pk" | "sk" | "entityType" | "createdAt" | "updatedAt" | "version" | "id" | "orderId" | "GSI1PK" | "GSI1SK">): ReturnRequestItem {
    const id = newReturnId(new Date(now));
    return returnRequestItemSchema.parse({
      ...keys.returnRequest(order.id, id),
      ...keys.returnsGsi1(now, id),
      entityType: ENTITY.returnRequest,
      createdAt: now,
      updatedAt: now,
      version: 1,
      id,
      orderId: order.id,
      ...fields,
    });
  }

  private async update(
    orderId: string,
    returnId: string,
    actor: AdminActor,
    fn: (request: ReturnRequestItem, order: OrderItem, now: string) => { next: ReturnRequestItem; action: string; detail: string },
  ): Promise<ReturnRequestItem> {
    let saved: ReturnRequestItem | undefined;
    await this.orders.change(orderId, async (order, now) => {
      const request = await this.repo.get(keys.returnRequest(orderId, returnId), returnRequestItemSchema);
      if (!request) throw new OrderRuleError(404, "request_not_found", "This request was not found.");
      const { next, action, detail } = fn(request, order, now);
      saved = returnRequestItemSchema.parse({ ...next, version: request.version + 1, updatedAt: now });
      return {
        history: [{ source: "admin", actor: actor.email, action, detail }],
        ops: [{ type: "put", item: saved, schema: returnRequestItemSchema, condition: "exists_version", expectedVersion: request.version }],
        audit: { actorEmail: actor.email, action: `order.${action}`, summary: `${orderId}: ${detail}`.slice(0, 500) },
      };
    });
    return saved!;
  }
}
