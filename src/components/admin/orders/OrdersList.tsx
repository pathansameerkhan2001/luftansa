import { Search } from "lucide-react";
import Link from "next/link";
import { ORDER_VIEWS, searchOrders, type OrderSearchParams, type OrderSearchResult, type OrderView } from "@/lib/orders/admin-queries";
import { getAdminOrderServices } from "@/lib/orders/admin-api";
import { ORDER_STATUSES, ORDER_STATUS_LABEL, PAYMENT_STATUSES, PAYMENT_STATUS_LABEL, type OrderItem, type OrderStatus } from "@/lib/orders/schemas";
import {
  AttentionBox,
  attentionNotes,
  BTN_PRIMARY_CLASS,
  BTN_SECONDARY_CLASS,
  ChannelBadge,
  dateTime,
  INPUT_CLASS,
  LABEL,
  LINK,
  Notice,
  PaymentPill,
  rupees,
  StatusPill,
} from "./order-ui";

const VIEW_HREF = (view: OrderView) => (view === "all" ? "/admin/orders" : `/admin/orders/view/${view}`);

function hrefWith(base: string, params: Partial<Record<keyof OrderSearchParams, string | undefined>>): string {
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v) qs.set(k, v);
  const s = qs.toString();
  return s ? `${base}?${s}` : base;
}

function OrderRow({ order }: { order: OrderItem }) {
  const units = order.items.reduce((n, l) => n + l.quantity, 0);
  const notes = attentionNotes(order);
  return (
    <li data-order-id={order.id} className="rounded-2xl border border-[#e3d6bd] bg-[#fffdf8] p-4 transition-colors hover:border-[#c9b07a] sm:p-5">
      <div className="grid gap-3 md:grid-cols-[minmax(0,1.3fr)_minmax(0,1.2fr)_minmax(0,0.8fr)_15rem] md:items-center">
        <div className="min-w-0">
          <Link href={`/admin/orders/${order.id}`} className={`font-mono text-[14px] font-semibold ${LINK}`}>
            {order.id}
          </Link>
          <p className="mt-1 text-[12.5px] text-brand-text/65">{dateTime(order.createdAt)}</p>
          <div className="mt-1">
            <ChannelBadge channel={order.channel} />
          </div>
        </div>
        <div className="min-w-0 text-[13.5px]">
          <p className="truncate font-medium text-brand-black">{order.customer.name}</p>
          <p className="text-brand-text/70">+91 {order.customer.phone}</p>
          <p className="truncate text-[12.5px] text-brand-text/60">
            {order.customer.city}, {order.customer.state}
          </p>
        </div>
        <div className="text-[13.5px]">
          <p className="font-semibold text-brand-black tabular-nums">{rupees(order.totalPaise)}</p>
          <p className="text-[12.5px] text-brand-text/65">
            {units} item{units === 1 ? "" : "s"} · {order.items.length} line{order.items.length === 1 ? "" : "s"}
          </p>
        </div>
        <div className="flex flex-wrap gap-1.5 md:flex-col md:items-end">
          <StatusPill status={order.orderStatus} />
          <PaymentPill status={order.paymentStatus} />
        </div>
      </div>
      {notes.length ? (
        <div className="mt-3">
          <AttentionBox notes={notes} />
        </div>
      ) : null}
    </li>
  );
}

function Filters({ view, params, statusChoices }: { view: OrderView; params: OrderSearchParams; statusChoices: readonly OrderStatus[] | null }) {
  const base = VIEW_HREF(view);
  return (
    <form method="get" action={base} role="search" aria-label="Search and filter orders" className="rounded-2xl border border-[#e3d6bd] bg-white p-4 sm:p-5">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
        <label className="block sm:col-span-2 lg:col-span-2">
          <span className={LABEL}>Search</span>
          <span className="relative mt-1 block">
            <Search aria-hidden="true" className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-brand-text/40" />
            <input name="q" defaultValue={params.q ?? ""} placeholder="Order ID, mobile number or name" className={`${INPUT_CLASS} pl-9`} maxLength={80} />
          </span>
        </label>
        {statusChoices === null || statusChoices.length > 1 ? (
          <label className="block">
            <span className={LABEL}>Order status</span>
            <select name="status" defaultValue={params.status ?? ""} className={`${INPUT_CLASS} mt-1`}>
              {statusChoices === null ? <option value="">All statuses</option> : null}
              {(statusChoices ?? ORDER_STATUSES).map((s) => (
                <option key={s} value={s}>
                  {ORDER_STATUS_LABEL[s]}
                </option>
              ))}
            </select>
          </label>
        ) : null}
        <label className="block">
          <span className={LABEL}>Payment</span>
          <select name="payment" defaultValue={params.payment ?? ""} className={`${INPUT_CLASS} mt-1`}>
            <option value="">All payments</option>
            {PAYMENT_STATUSES.map((s) => (
              <option key={s} value={s}>
                {PAYMENT_STATUS_LABEL[s]}
              </option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className={LABEL}>Channel</span>
          <select name="channel" defaultValue={params.channel ?? ""} className={`${INPUT_CLASS} mt-1`}>
            <option value="">All channels</option>
            <option value="online">Online (Razorpay)</option>
            <option value="whatsapp">WhatsApp</option>
          </select>
        </label>
        <label className="block">
          <span className={LABEL}>Sort</span>
          <select name="sort" defaultValue={params.sort} className={`${INPUT_CLASS} mt-1`}>
            <option value="newest">Newest first</option>
            <option value="oldest">Oldest first</option>
          </select>
        </label>
        <label className="block">
          <span className={LABEL}>From</span>
          <input type="date" name="from" defaultValue={params.from ?? ""} className={`${INPUT_CLASS} mt-1`} />
        </label>
        <label className="block">
          <span className={LABEL}>To</span>
          <input type="date" name="to" defaultValue={params.to ?? ""} className={`${INPUT_CLASS} mt-1`} />
        </label>
        <div className="flex items-end gap-2 sm:col-span-2 lg:col-span-4 lg:justify-end">
          <Link href={base} className={BTN_SECONDARY_CLASS}>
            Clear
          </Link>
          <button type="submit" className={BTN_PRIMARY_CLASS}>
            Apply
          </button>
        </div>
      </div>
      <p className="mt-3 text-[12px] text-brand-text/55">Dates are in India time. A full order ID or a 10-digit mobile number finds orders directly.</p>
    </form>
  );
}

/** Orders list for "All Orders" and each status section. Server Component; the caller has verified the admin session. */
export async function OrdersList({ view, params }: { view: OrderView; params: OrderSearchParams }) {
  const def = ORDER_VIEWS[view];
  const statusChoices = def.statuses;
  // A section always lists one of its own statuses.
  const effective: OrderSearchParams = statusChoices && (!params.status || !statusChoices.includes(params.status as never)) ? { ...params, status: statusChoices[0] } : params;

  const services = getAdminOrderServices();
  let result: OrderSearchResult | null = null;
  let counts: Record<OrderStatus, number> | null = null;
  let total = 0;
  let error: string | null = null;
  if (services) {
    try {
      [result, counts, total] = await Promise.all([searchOrders(services.orders, effective), services.orders.countByStatus(), services.orders.countAll()]);
    } catch (e) {
      console.error("[admin] order list failed:", e instanceof Error ? e.name : "unknown error");
      error = "Orders could not be loaded. Please try again.";
    }
  }
  const indexed = counts ? Object.values(counts).reduce((a, b) => a + b, 0) : 0;
  const filtered = Boolean(effective.q || effective.payment || effective.channel || effective.from || effective.to || (statusChoices === null && effective.status));
  const base = VIEW_HREF(view);
  const keep = { q: effective.q, status: statusChoices && statusChoices.length === 1 ? undefined : effective.status, payment: effective.payment, channel: effective.channel, from: effective.from, to: effective.to, sort: effective.sort === "oldest" ? "oldest" : undefined };

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <div>
        <p className="text-[11.5px] font-semibold tracking-[0.18em] text-[#7a5a2b] uppercase">Orders</p>
        <h1 className="mt-1 font-serif text-[28px] leading-tight font-semibold text-brand-black sm:text-[32px]">{def.label}</h1>
        <p className="mt-1.5 max-w-3xl text-[14px] leading-relaxed text-brand-text/70">
          {view === "failed-payments"
            ? "Online orders whose Razorpay payment failed. The shopper was not charged; they can retry from their bag."
            : view === "pending"
              ? "WhatsApp orders waiting for your confirmation, and online orders whose payment has not completed."
              : "Online (Razorpay) and WhatsApp orders. Payment status comes only from verified Razorpay data or a recorded offline payment."}
        </p>
      </div>

      {counts ? (
        <nav aria-label="Orders by status" className="flex flex-wrap gap-2">
          {(Object.keys(ORDER_VIEWS) as OrderView[]).map((v) => {
            const n = v === "all" ? total : (ORDER_VIEWS[v].statuses ?? []).reduce((sum, s) => sum + counts![s], 0);
            const current = v === view;
            return (
              <Link
                key={v}
                href={VIEW_HREF(v)}
                aria-current={current ? "page" : undefined}
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[12.5px] font-medium ${current ? "border-brand-black bg-brand-black text-white" : "border-[#d9c79f] bg-white text-brand-text hover:border-brand-black"}`}
              >
                {ORDER_VIEWS[v].label.replace(/ Orders$/, "")}
                <span className={`tabular-nums ${current ? "text-white/75" : "text-brand-text/55"}`}>{n}</span>
              </Link>
            );
          })}
        </nav>
      ) : null}

      {counts && indexed < total ? (
        <Notice>
          {total - indexed} order{total - indexed === 1 ? " was" : "s were"} placed before the order-management update and {total - indexed === 1 ? "is" : "are"} listed under All Orders only until the one-time backfill is run.
        </Notice>
      ) : null}

      {statusChoices && statusChoices.length > 1 ? (
        <div className="flex flex-wrap gap-2" role="group" aria-label="Pending order type">
          {statusChoices.map((s) => (
            <Link
              key={s}
              href={hrefWith(base, { ...keep, status: s })}
              aria-current={effective.status === s ? "true" : undefined}
              className={`rounded-xl border px-3.5 py-2 text-[13px] font-medium ${effective.status === s ? "border-brand-black bg-[#161513] text-[#e9d6ab]" : "border-[#d9c79f] bg-white hover:border-brand-black"}`}
            >
              {s === "WHATSAPP_ENQUIRY" ? "WhatsApp · awaiting confirmation" : "Online · awaiting payment"} ({counts?.[s] ?? 0})
            </Link>
          ))}
        </div>
      ) : null}

      <Filters view={view} params={effective} statusChoices={statusChoices} />

      {!services ? (
        <Notice>The store database is not configured, so orders cannot be shown.</Notice>
      ) : error ? (
        <Notice tone="error">{error}</Notice>
      ) : result ? (
        <section aria-label="Orders">
          <p className="mb-3 text-[13px] text-brand-text/65" aria-live="polite">
            {result.items.length === 0
              ? filtered
                ? "No orders match these filters."
                : effective.cursor
                  ? "No more orders."
                  : "No orders here yet."
              : `${result.items.length} order${result.items.length === 1 ? "" : "s"}${result.mode === "mobile" ? " for this mobile number" : result.mode === "order_id" ? " with this ID" : ""}`}
            {result.limitReached ? ` · searched ${result.scanned} orders; use “Continue search” for older ones` : ""}
          </p>
          {result.items.length ? (
            <ul className="space-y-3">
              {result.items.map((o) => (
                <OrderRow key={o.id} order={o} />
              ))}
            </ul>
          ) : null}
          <nav aria-label="Order pages" className="mt-5 flex flex-wrap justify-between gap-3 text-[14px]">
            {effective.cursor ? (
              <Link href={hrefWith(base, keep)} className={LINK}>
                ← First page
              </Link>
            ) : (
              <span />
            )}
            {result.cursor ? (
              <Link href={hrefWith(base, { ...keep, cursor: result.cursor })} className={LINK}>
                {result.limitReached ? "Continue search →" : "Next page →"}
              </Link>
            ) : null}
          </nav>
        </section>
      ) : null}
    </div>
  );
}
