/**
 * Admin order and customer search (server only; every parameter validated).
 *
 * DynamoDB has no free-text index, so:
 * - an order ID is an exact lookup; a mobile number goes through the
 *   customer's order pointers (exact, complete);
 * - status uses the status index (GSI2), dates a sort-key range, newest or
 *   oldest first;
 * - payment, channel and name/email text are filtered while reading the
 *   index in pages, up to MAX_SCAN orders per request. When that limit is
 *   reached, the result says so and "Load more" continues from there:
 *   nothing is silently missing.
 */
import { z } from "zod";
import { OrdersService } from "./orders-service";
import {
  indianMobileSchema,
  orderIdSchema,
  ORDER_CHANNELS,
  ORDER_STATUSES,
  PAYMENT_STATUSES,
  customerIdFor,
  type CustomerProfileItem,
  type OrderItem,
  type OrderStatus,
} from "./schemas";

export const ADMIN_PAGE_SIZE = 25;
export const MAX_SCAN = 500;
const BATCH = 50;

/** Admin order sections (sidebar). `statuses`: the status filter choices of the section (first = default). */
export const ORDER_VIEWS = {
  all: { label: "All Orders", statuses: null },
  pending: { label: "Pending Orders", statuses: ["WHATSAPP_ENQUIRY", "PENDING_PAYMENT"] },
  confirmed: { label: "Confirmed Orders", statuses: ["CONFIRMED"] },
  processing: { label: "Processing Orders", statuses: ["PROCESSING"] },
  packed: { label: "Packed Orders", statuses: ["PACKED"] },
  shipped: { label: "Shipped Orders", statuses: ["SHIPPED"] },
  "out-for-delivery": { label: "Out for Delivery", statuses: ["OUT_FOR_DELIVERY"] },
  delivered: { label: "Delivered Orders", statuses: ["DELIVERED"] },
  cancelled: { label: "Cancelled Orders", statuses: ["CANCELLED"] },
  "failed-payments": { label: "Failed Payments", statuses: ["PAYMENT_FAILED"] },
} as const satisfies Record<string, { label: string; statuses: readonly OrderStatus[] | null }>;
export type OrderView = keyof typeof ORDER_VIEWS;
export const isOrderView = (v: string): v is OrderView => Object.hasOwn(ORDER_VIEWS, v);

const dateParam = z.iso.date().optional().catch(undefined);
const blankToUndefined = (v: unknown) => (typeof v === "string" && v.trim() === "" ? undefined : v);

/** Query-string parameters of the order lists. Invalid values are dropped, never trusted. */
export const orderSearchParamsSchema = z.object({
  q: z.preprocess(blankToUndefined, z.string().trim().max(80).optional()).catch(undefined),
  status: z.preprocess(blankToUndefined, z.enum(ORDER_STATUSES).optional()).catch(undefined),
  payment: z.preprocess(blankToUndefined, z.enum(PAYMENT_STATUSES).optional()).catch(undefined),
  channel: z.preprocess(blankToUndefined, z.enum(ORDER_CHANNELS).optional()).catch(undefined),
  from: z.preprocess(blankToUndefined, dateParam),
  to: z.preprocess(blankToUndefined, dateParam),
  sort: z.enum(["newest", "oldest"]).catch("newest"),
  cursor: z.preprocess(blankToUndefined, z.string().regex(/^[A-Za-z0-9_-]{1,2048}$/).optional()).catch(undefined),
});
export type OrderSearchParams = z.infer<typeof orderSearchParamsSchema>;

/** Next.js searchParams (string | string[]) → validated parameters. */
export function parseOrderSearchParams(raw: Record<string, string | string[] | undefined>): OrderSearchParams {
  const first = Object.fromEntries(Object.entries(raw).map(([k, v]) => [k, Array.isArray(v) ? v[0] : v]));
  return orderSearchParamsSchema.parse(first);
}

export interface OrderSearchResult {
  items: OrderItem[];
  /** Continue from here ("Load more"). */
  cursor?: string;
  mode: "order_id" | "mobile" | "index";
  /** Orders read for this page (index mode). */
  scanned: number;
  /** The read limit was reached before the page filled: more matches may follow. */
  limitReached: boolean;
}

/** India date (YYYY-MM-DD) → the UTC ISO bound of that day. */
export const istDayStart = (date: string) => new Date(`${date}T00:00:00.000+05:30`).toISOString();
export const istDayEnd = (date: string) => new Date(`${date}T23:59:59.999+05:30`).toISOString();

function matcher(p: OrderSearchParams, text?: string) {
  const needle = text?.toLowerCase();
  const fromIso = p.from ? istDayStart(p.from) : undefined;
  const toIso = p.to ? istDayEnd(p.to) : undefined;
  return (o: OrderItem) =>
    (!p.status || o.orderStatus === p.status) &&
    (!p.payment || o.paymentStatus === p.payment) &&
    (!p.channel || o.channel === p.channel) &&
    (!fromIso || o.createdAt >= fromIso) &&
    (!toIso || o.createdAt <= toIso) &&
    (!needle || o.id.toLowerCase().includes(needle) || o.customer.name.toLowerCase().includes(needle) || o.customer.email.toLowerCase().includes(needle));
}

const byCreated = (oldestFirst: boolean) => (a: OrderItem, b: OrderItem) => (oldestFirst ? a.createdAt.localeCompare(b.createdAt) : b.createdAt.localeCompare(a.createdAt));

export async function searchOrders(orders: OrdersService, p: OrderSearchParams): Promise<OrderSearchResult> {
  const q = p.q?.trim();
  const oldestFirst = p.sort === "oldest";

  // 1. Exact order ID.
  if (q && orderIdSchema.safeParse(q.toUpperCase()).success) {
    const order = await orders.get(q.toUpperCase());
    return { items: order && matcher({ ...p, q: undefined })(order) ? [order] : [], mode: "order_id", scanned: order ? 1 : 0, limitReached: false };
  }

  // 2. Mobile number: the customer's order pointers.
  const phone = q && /^[+\d\s()-]{10,16}$/.test(q) ? indianMobileSchema.safeParse(q) : null;
  if (phone?.success) {
    const ids: string[] = [];
    let cursor: string | undefined;
    do {
      const page = await orders.listCustomerOrderIds(customerIdFor(phone.data), { limit: 100, cursor });
      ids.push(...page.orderIds);
      cursor = page.cursor;
    } while (cursor && ids.length < MAX_SCAN);
    const found = (await Promise.all(ids.map((id) => orders.get(id)))).filter((o): o is OrderItem => Boolean(o));
    return { items: found.filter(matcher({ ...p, q: undefined })).sort(byCreated(oldestFirst)), mode: "mobile", scanned: found.length, limitReached: Boolean(cursor) };
  }

  // 3. Index read (status → GSI2, otherwise GSI1), filtered while reading.
  const createdBetween = [p.from ? istDayStart(p.from) : undefined, p.to ? istDayEnd(p.to) : undefined] as const;
  const inMemory = Boolean(q || p.payment || p.channel);
  const matches = matcher(p, q);
  const items: OrderItem[] = [];
  let cursor = p.cursor;
  let scanned = 0;
  do {
    const options = { limit: inMemory ? BATCH : ADMIN_PAGE_SIZE, cursor, oldestFirst, createdBetween };
    const page = p.status ? await orders.listByStatus(p.status, options) : await orders.listRecent(options);
    scanned += page.items.length;
    items.push(...page.items.filter(matches));
    cursor = page.cursor;
  } while (inMemory && cursor && items.length < ADMIN_PAGE_SIZE && scanned < MAX_SCAN);
  return { items, cursor, mode: "index", scanned, limitReached: Boolean(cursor) && items.length < ADMIN_PAGE_SIZE };
}

/* ------------------------------------------------------------------------ */
/* Customers                                                                 */
/* ------------------------------------------------------------------------ */

export const customerSearchParamsSchema = z.object({
  q: z.preprocess(blankToUndefined, z.string().trim().max(80).optional()).catch(undefined),
  cursor: z.preprocess(blankToUndefined, z.string().regex(/^[A-Za-z0-9_-]{1,2048}$/).optional()).catch(undefined),
});

export async function searchCustomers(
  orders: OrdersService,
  raw: Record<string, string | string[] | undefined>,
): Promise<{ items: CustomerProfileItem[]; cursor?: string; limitReached: boolean }> {
  const p = customerSearchParamsSchema.parse(Object.fromEntries(Object.entries(raw).map(([k, v]) => [k, Array.isArray(v) ? v[0] : v])));
  const q = p.q?.trim();
  const phone = q && /^[+\d\s()-]{10,16}$/.test(q) ? indianMobileSchema.safeParse(q) : null;
  if (phone?.success) {
    const c = await orders.getCustomer(customerIdFor(phone.data));
    return { items: c ? [c] : [], limitReached: false };
  }
  const needle = q?.toLowerCase();
  const items: CustomerProfileItem[] = [];
  let cursor = p.cursor;
  let scanned = 0;
  do {
    const page = await orders.listCustomers({ limit: needle ? BATCH : ADMIN_PAGE_SIZE, cursor });
    scanned += page.items.length;
    items.push(...page.items.filter((c) => !needle || c.name.toLowerCase().includes(needle) || (c.email ?? "").toLowerCase().includes(needle)));
    cursor = page.cursor;
  } while (needle && cursor && items.length < ADMIN_PAGE_SIZE && scanned < MAX_SCAN);
  return { items, cursor, limitReached: Boolean(needle && cursor) && items.length < ADMIN_PAGE_SIZE };
}

/** Money summary of a customer's orders: what was actually received (net of refunds), by channel. Never estimated. */
export function customerTotals(list: readonly OrderItem[]) {
  let onlinePaise = 0;
  let offlinePaise = 0;
  let paidOrders = 0;
  for (const o of list) {
    if (o.channel === "online" && o.razorpayPaymentId && ["PAID", "PARTIALLY_REFUNDED", "REFUNDED"].includes(o.paymentStatus)) {
      onlinePaise += o.totalPaise - o.refundedPaise;
      paidOrders++;
    } else if (o.channel === "whatsapp" && o.offlinePayment) {
      offlinePaise += o.offlinePayment.amountPaise;
      paidOrders++;
    }
  }
  return { onlinePaise, offlinePaise, paidOrders };
}
