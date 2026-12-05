import type { Metadata } from "next";
import Link from "next/link";
import { AlertTriangle } from "lucide-react";
import { formatInr } from "@/data/products";
import { requireAdminPage } from "@/lib/auth/require-admin";
import { ORDER_STATUS_LABEL, PAYMENT_STATUS_LABEL, type OrderItem, type OrderStatus, type PaymentStatus } from "@/lib/orders/schemas";
import { getOrdersService } from "@/lib/orders/server";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Orders" };

const STATUS_TONE: Partial<Record<OrderStatus | PaymentStatus, string>> = {
  PAID: "bg-[#e7f3e3] text-[#2f5a2b] ring-[#bcd5b6]",
  CAPTURED: "bg-[#e7f3e3] text-[#2f5a2b] ring-[#bcd5b6]",
  PAYMENT_FAILED: "bg-[#fbeee9] text-[#9a3b2b] ring-[#e2b8ab]",
  FAILED: "bg-[#fbeee9] text-[#9a3b2b] ring-[#e2b8ab]",
  CANCELLED: "bg-[#f1efea] text-brand-text/70 ring-[#ddd6c8]",
  WHATSAPP_ENQUIRY: "bg-[#eaf4f0] text-[#245a48] ring-[#b9d8cc]",
};

function Pill({ value, label }: { value: OrderStatus | PaymentStatus; label: string }) {
  return (
    <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11.5px] font-semibold ring-1 ${STATUS_TONE[value] ?? "bg-[#fbf3e2] text-[#7a5a2b] ring-[#e3d6bd]"}`}>
      {label}
    </span>
  );
}

const dateTime = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" });

function Attention({ order }: { order: OrderItem }) {
  const notes = [
    order.stockIssue,
    order.paymentMismatch ? `Payment mismatch: ${order.paymentMismatch}` : undefined,
    order.extraPaymentIds?.length ? `Extra captured payment(s) to refund: ${order.extraPaymentIds.join(", ")}` : undefined,
  ].filter((n): n is string => Boolean(n));
  if (notes.length === 0) return null;
  return (
    <div className="mt-3 flex gap-2 rounded-xl bg-[#fbf3e2] p-3 text-[13px] text-[#7a5a2b] ring-1 ring-[#e3d6bd]">
      <AlertTriangle aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
      <ul className="space-y-1">
        {notes.map((n) => (
          <li key={n}>{n}</li>
        ))}
      </ul>
    </div>
  );
}

function OrderCard({ order }: { order: OrderItem }) {
  const c = order.customer;
  return (
    <li data-order-id={order.id} className="rounded-2xl border border-[#e3d6bd] bg-[#fffdf8] p-5 shadow-[0_1px_2px_rgba(23,23,23,0.04)]">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="font-mono text-[14px] font-semibold text-brand-black">{order.id}</p>
          <p className="mt-0.5 text-[12.5px] text-brand-text/65">
            {dateTime.format(new Date(order.createdAt))} · {order.channel === "online" ? "Online payment" : "WhatsApp"}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Pill value={order.orderStatus} label={ORDER_STATUS_LABEL[order.orderStatus]} />
          <Pill value={order.paymentStatus} label={`Payment: ${PAYMENT_STATUS_LABEL[order.paymentStatus]}`} />
        </div>
      </div>

      <div className="mt-4 grid gap-5 text-[13.5px] md:grid-cols-[minmax(0,5fr)_minmax(0,4fr)_minmax(0,3fr)]">
        <div>
          <h3 className="text-[11.5px] font-semibold tracking-[0.12em] text-brand-text/55 uppercase">Products</h3>
          <ul className="mt-1.5 space-y-1">
            {order.items.map((l) => (
              <li key={`${l.productId}:${l.variantId}`} className="flex justify-between gap-3">
                <span className="min-w-0">
                  {l.productName} <span className="text-brand-text/60">· {l.sizeLabel} × {l.quantity}</span>
                </span>
                <span className="shrink-0 tabular-nums">{formatInr(l.lineTotalPaise / 100)}</span>
              </li>
            ))}
          </ul>
          <p className="mt-2 flex justify-between gap-3 border-t border-[#ece3d0] pt-2 font-semibold">
            <span>Total {order.deliveryPaise === 0 ? "(free delivery)" : `(incl. delivery ${formatInr(order.deliveryPaise / 100)})`}</span>
            <span className="tabular-nums">
              {formatInr(order.totalPaise / 100)} {order.currency}
            </span>
          </p>
        </div>
        <div>
          <h3 className="text-[11.5px] font-semibold tracking-[0.12em] text-brand-text/55 uppercase">Customer</h3>
          <p className="mt-1.5 leading-relaxed break-words">
            <span className="font-medium">{c.name}</span>
            <br />
            +91 {c.phone} · {c.email}
            <br />
            {c.addressLine1}
            {c.addressLine2 ? `, ${c.addressLine2}` : ""}
            <br />
            {c.city}, {c.state} – {c.pincode}
          </p>
        </div>
        <div>
          <h3 className="text-[11.5px] font-semibold tracking-[0.12em] text-brand-text/55 uppercase">Payment</h3>
          <dl className="mt-1.5 space-y-1 break-all">
            <dt className="sr-only">Payment ID</dt>
            <dd>{order.razorpayPaymentId ?? <span className="text-brand-text/50">No payment ID</span>}</dd>
            {order.razorpayOrderId ? (
              <>
                <dt className="sr-only">Razorpay order ID</dt>
                <dd className="text-[12px] text-brand-text/60">{order.razorpayOrderId}</dd>
              </>
            ) : null}
            {order.paymentMethod ? (
              <>
                <dt className="sr-only">Method</dt>
                <dd className="text-[12px] text-brand-text/60">Method: {order.paymentMethod}</dd>
              </>
            ) : null}
            {order.paidAt ? (
              <>
                <dt className="sr-only">Paid at</dt>
                <dd className="text-[12px] text-brand-text/60">Paid {dateTime.format(new Date(order.paidAt))}</dd>
              </>
            ) : null}
            {order.lastPaymentError && order.orderStatus !== "PAID" ? (
              <>
                <dt className="sr-only">Last error</dt>
                <dd className="text-[12px] text-[#9a3b2b]">{order.lastPaymentError.description ?? order.lastPaymentError.code ?? "Payment failed"}</dd>
              </>
            ) : null}
          </dl>
        </div>
      </div>
      <Attention order={order} />
    </li>
  );
}

/** Admin → Orders: read-only list of online and WhatsApp orders, newest first (GSI1, no scans). */
export default async function AdminOrdersPage({ searchParams }: { searchParams: Promise<{ cursor?: string }> }) {
  await requireAdminPage();
  const { cursor } = await searchParams;
  const orders = getOrdersService();

  let result: { items: OrderItem[]; cursor?: string } | null = null;
  let error: string | null = null;
  if (orders) {
    try {
      result = await orders.listRecent({ limit: 25, cursor });
    } catch (e) {
      console.error("[admin] Orders listing failed:", e instanceof Error ? e.name : "unknown error");
      error = "Orders could not be loaded. Please try again.";
    }
  }

  return (
    <div className="mx-auto max-w-6xl">
      <div>
        <h1 className="font-serif text-[30px] leading-tight font-semibold sm:text-[34px]">Orders</h1>
        <p className="mt-1 text-[14px] text-brand-text/70">
          Online (Razorpay) and WhatsApp orders, newest first. Payment status comes only from server-verified Razorpay data. Read-only.
        </p>
      </div>

      {!orders ? (
        <p className="mt-6 rounded-2xl border border-[#e3d6bd] bg-[#fffdf8] p-6 text-[14px]">The store database is not configured, so orders cannot be shown.</p>
      ) : error ? (
        <p role="alert" className="mt-6 rounded-2xl border border-[#e2b8ab] bg-[#fbeee9] p-6 text-[14px] text-[#7d2f21]">
          {error}
        </p>
      ) : result && result.items.length === 0 ? (
        <p className="mt-6 rounded-2xl border border-[#e3d6bd] bg-[#fffdf8] p-6 text-[14px] text-brand-text/75">{cursor ? "No older orders." : "No orders yet."}</p>
      ) : result ? (
        <>
          <ul className="mt-6 space-y-4">
            {result.items.map((o) => (
              <OrderCard key={o.id} order={o} />
            ))}
          </ul>
          <nav aria-label="Order pages" className="mt-6 flex justify-between text-[14px]">
            {cursor ? (
              <Link href="/admin/orders" className="font-medium underline underline-offset-4">
                ← Newest orders
              </Link>
            ) : (
              <span />
            )}
            {result.cursor ? (
              <Link href={`/admin/orders?cursor=${encodeURIComponent(result.cursor)}`} className="font-medium underline underline-offset-4">
                Older orders →
              </Link>
            ) : null}
          </nav>
        </>
      ) : null}
    </div>
  );
}
