import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ClipboardList, CreditCard, History, MapPin, MessageCircle, Package, RotateCcw, Truck, User } from "lucide-react";
import type { ReactNode } from "react";
import { OrderActions, ReturnDecision } from "@/components/admin/orders/OrderActions";
import {
  AttentionBox,
  attentionNotes,
  BackLink,
  calendarDate,
  ChannelBadge,
  dateTime,
  LABEL,
  LINK,
  Notice,
  PANEL,
  PaymentPill,
  ReturnPill,
  rupees,
  StatusPill,
} from "@/components/admin/orders/order-ui";
import { requireAdminPage } from "@/lib/auth/require-admin";
import { getAdminOrderServices } from "@/lib/orders/admin-api";
import { allowedAdminTransitions, FULFILMENT_STATUSES, SHIPMENT_EDITABLE } from "@/lib/orders/lifecycle";
import type { OrderHistoryEntry } from "@/lib/orders/orders-service";
import { isPaidLike, ORDER_STATUS_LABEL, orderIdSchema, PAYMENT_STATUS_LABEL, type OrderItem, type ReturnRequestItem } from "@/lib/orders/schemas";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Order details" };

function Panel({ icon, title, children, id }: { icon: ReactNode; title: string; children: ReactNode; id?: string }) {
  return (
    <section aria-labelledby={id} className={PANEL}>
      <h2 id={id} className="flex items-center gap-2 font-serif text-[20px] leading-tight font-semibold text-brand-black">
        <span className="inline-flex size-8 items-center justify-center rounded-lg border border-brand-gold/30 bg-brand-cream text-brand-text/70">{icon}</span>
        {title}
      </h2>
      <div className="mt-4">{children}</div>
    </section>
  );
}

function Facts({ rows }: { rows: [string, ReactNode][] }) {
  return (
    <dl className="grid gap-x-4 gap-y-2 text-[13.5px] sm:grid-cols-[10rem_minmax(0,1fr)]">
      {rows.map(([k, v]) => (
        <div key={k} className="contents">
          <dt className="text-brand-text/60">{k}</dt>
          <dd className="min-w-0 break-words text-brand-black">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

const SOURCE_LABEL: Record<OrderHistoryEntry["source"], string> = {
  checkout: "Customer (checkout)",
  verify: "Customer (payment verified with Razorpay)",
  webhook: "Razorpay (signed webhook)",
  system: "System",
  admin: "Admin",
  tracking: "Customer (order tracking)",
};
const ACTION_LABEL: Record<string, string> = {
  order_created: "Order placed online",
  whatsapp_order_created: "WhatsApp order placed",
  whatsapp_enquiry_created: "WhatsApp order placed",
  razorpay_order_created: "Razorpay payment started",
  payment_captured: "Payment received",
  payment_captured_after_cancellation: "Payment received after cancellation",
  payment_failed: "Payment failed",
  payment_mismatch: "Payment did not match the order",
  extra_payment_captured: "Extra payment received",
  checkout_dismissed: "Payment window closed",
  signature_invalid: "Invalid payment signature rejected",
  status_changed: "Status changed",
  stock_restored: "Stock restored",
  shipment_added: "Courier details added",
  shipment_updated: "Courier details updated",
  offline_payment_recorded: "Offline payment recorded",
  refund_pending: "Refund started",
  refund_processed: "Refund processed",
  refund_failed: "Refund failed",
  refund_ignored: "Refund ignored",
  refund_requested: "Refund request recorded",
  return_requested: "Return requested",
  return_approved: "Return approved",
  return_rejected: "Return rejected",
  return_completed: "Return completed",
};

function HistoryList({ entries }: { entries: OrderHistoryEntry[] }) {
  if (!entries.length) return <p className="text-[13.5px] text-brand-text/65">No history recorded.</p>;
  return (
    <ol className="space-y-3">
      {[...entries].reverse().map((h, i) => (
        <li key={`${h.at}-${i}`} className="relative border-l-2 border-[#e3d6bd] pl-4">
          <span aria-hidden="true" className="absolute top-1.5 -left-[5px] size-2 rounded-full bg-brand-gold" />
          <p className="text-[13.5px] font-medium text-brand-black">
            {ACTION_LABEL[h.action] ?? h.action.replace(/_/g, " ")}
            {h.fromStatus && h.toStatus ? (
              <span className="font-normal text-brand-text/75">
                {" "}
                · {ORDER_STATUS_LABEL[h.fromStatus]} → {ORDER_STATUS_LABEL[h.toStatus]}
              </span>
            ) : null}
            {h.fromPayment && h.toPayment ? (
              <span className="font-normal text-brand-text/75">
                {" "}
                · payment {PAYMENT_STATUS_LABEL[h.fromPayment].toLowerCase()} → {PAYMENT_STATUS_LABEL[h.toPayment].toLowerCase()}
              </span>
            ) : null}
          </p>
          {h.detail ? <p className="text-[13px] break-words text-brand-text/75">{h.detail}</p> : null}
          <p className="text-[12px] text-brand-text/55">
            {dateTime(h.at)} · {h.actor ? `${SOURCE_LABEL[h.source]}: ${h.actor}` : SOURCE_LABEL[h.source]}
          </p>
        </li>
      ))}
    </ol>
  );
}

function PaymentRecord({ order }: { order: OrderItem }) {
  if (order.channel === "whatsapp") {
    const p = order.offlinePayment;
    return p ? (
      <Facts
        rows={[
          ["Type", "Offline payment (WhatsApp order)"],
          ["Method", p.method === "UPI" ? "UPI" : "Cash"],
          ["Amount", rupees(p.amountPaise)],
          ["Received on", calendarDate(p.receivedOn)],
          ...(p.reference ? ([["Reference", p.reference]] as [string, ReactNode][]) : []),
          ["Recorded by", `${p.recordedBy} · ${dateTime(p.recordedAt)}`],
        ]}
      />
    ) : (
      <p className="text-[13.5px] text-brand-text/75">
        No payment recorded. WhatsApp orders are not paid online: once the order is confirmed and the customer has paid by UPI or cash, record it here.
      </p>
    );
  }
  return (
    <div className="space-y-4">
      <Facts
        rows={[
          ["Type", "Online payment (Razorpay)"],
          ["Razorpay order", order.razorpayOrderId ?? "Not created"],
          ["Payment ID", order.razorpayPaymentId ?? "None yet"],
          ...(order.paymentMethod ? ([["Method", order.paymentMethod.toUpperCase()]] as [string, ReactNode][]) : []),
          ...(order.paidAt ? ([["Paid", dateTime(order.paidAt)]] as [string, ReactNode][]) : []),
          ...(order.refundedPaise ? ([["Refunded", rupees(order.refundedPaise)]] as [string, ReactNode][]) : []),
          ...(order.lastPaymentError && order.paymentStatus === "FAILED"
            ? ([["Last failure", `${order.lastPaymentError.description ?? order.lastPaymentError.code ?? "Payment failed"} · ${dateTime(order.lastPaymentError.at)}`]] as [string, ReactNode][])
            : []),
        ]}
      />
      {order.refunds.length ? (
        <div>
          <h3 className={LABEL}>Refunds (from Razorpay)</h3>
          <ul className="mt-2 space-y-1 text-[13.5px]">
            {order.refunds.map((r) => (
              <li key={r.id} className="flex flex-wrap justify-between gap-2">
                <span className="font-mono text-[12.5px]">
                  {r.id}
                  {r.extraPayment ? ` · extra payment ${r.paymentId}` : ""}
                </span>
                <span>
                  {rupees(r.amountPaise)} · {r.status} · {dateTime(r.at)}
                </span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}

function ReturnsList({ order, requests }: { order: OrderItem; requests: ReturnRequestItem[] }) {
  if (!requests.length) return <p className="text-[13.5px] text-brand-text/65">No return or refund requests.</p>;
  const refundable = order.channel === "online" && isPaidLike(order.paymentStatus) ? order.totalPaise - order.refundedPaise : 0;
  return (
    <ul className="space-y-4">
      {requests.map((r) => (
        <li key={r.id} className="rounded-xl border border-[#efe6d4] p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="font-mono text-[13px] font-semibold">
              {r.id} · {r.type === "RETURN" ? "Return" : "Refund request"}
            </p>
            <ReturnPill status={r.status} />
          </div>
          <p className="mt-1.5 text-[13.5px] break-words">{r.reason}</p>
          {r.items.length ? (
            <p className="mt-1 text-[13px] text-brand-text/70">
              Items:{" "}
              {r.items
                .map((i) => {
                  const line = order.items.find((l) => l.productId === i.productId && l.variantId === i.variantId);
                  return `${line ? `${line.productName} ${line.sizeLabel}` : i.variantId} × ${i.quantity}`;
                })
                .join(", ")}
            </p>
          ) : null}
          {r.refundAmountPaise !== undefined ? <p className="mt-1 text-[13px] text-brand-text/70">Refund: {rupees(r.refundAmountPaise)}</p> : null}
          <p className="mt-1 text-[12px] text-brand-text/55">
            {r.requestedVia === "tracking" ? "Requested by the customer" : `Recorded by ${r.requestedBy}`} · {dateTime(r.createdAt)}
            {r.decision ? ` · decided by ${r.decision.by}${r.decision.note ? `: ${r.decision.note}` : ""}` : ""}
          </p>
          {r.status === "REQUESTED" || r.status === "APPROVED" ? <ReturnDecision orderId={order.id} returnId={r.id} status={r.status} refundablePaise={refundable} /> : null}
        </li>
      ))}
    </ul>
  );
}

/** India "today" (YYYY-MM-DD) for date inputs. */
const todayInIndia = () => new Date(Date.now() + 5.5 * 3600 * 1000).toISOString().slice(0, 10);

export default async function AdminOrderDetailsPage({ params }: { params: Promise<{ orderId: string }> }) {
  await requireAdminPage();
  const { orderId } = await params;
  if (!orderIdSchema.safeParse(orderId).success) notFound();
  const services = getAdminOrderServices();
  if (!services) {
    return (
      <div className="mx-auto max-w-5xl">
        <Notice>The store database is not configured.</Notice>
      </div>
    );
  }
  const order = await services.orders.get(orderId);
  if (!order) notFound();
  const [history, requests] = await Promise.all([services.orders.history(orderId), services.returns.listForOrder(orderId)]);
  const c = order.customer;
  const refundable = order.channel === "online" && isPaidLike(order.paymentStatus) && order.razorpayPaymentId ? order.totalPaise - order.refundedPaise : 0;

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <BackLink href="/admin/orders">All orders</BackLink>
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <p className="text-[11.5px] font-semibold tracking-[0.18em] text-[#7a5a2b] uppercase">Order</p>
          <h1 className="mt-1 font-mono text-[24px] font-semibold break-all text-brand-black sm:text-[28px]">{order.id}</h1>
          <p className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-brand-text/70">
            <ChannelBadge channel={order.channel} />
            <span>Placed {dateTime(order.createdAt)}</span>
            <span>Last updated {dateTime(order.updatedAt)}</span>
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <StatusPill status={order.orderStatus} />
          <PaymentPill status={order.paymentStatus} />
        </div>
      </header>

      <AttentionBox notes={attentionNotes(order)} />
      {order.cancellation ? (
        <Notice>
          Cancelled {dateTime(order.cancellation.at)} by {order.cancellation.by}: {order.cancellation.reason}
        </Notice>
      ) : null}

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]">
        <div className="space-y-5">
          <Panel icon={<Package aria-hidden="true" className="size-4" />} title="Items" id="items">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[30rem] text-[13.5px]">
                <thead>
                  <tr className="border-b border-[#efe6d4] text-left">
                    <th scope="col" className={`pb-2 ${LABEL}`}>Product</th>
                    <th scope="col" className={`pb-2 ${LABEL}`}>Size</th>
                    <th scope="col" className={`pb-2 text-right ${LABEL}`}>Qty</th>
                    <th scope="col" className={`pb-2 text-right ${LABEL}`}>Unit price</th>
                    <th scope="col" className={`pb-2 text-right ${LABEL}`}>Total</th>
                  </tr>
                </thead>
                <tbody>
                  {order.items.map((l) => (
                    <tr key={`${l.productId}:${l.variantId}`} className="border-b border-[#f4eee2]">
                      <td className="py-2 pr-3">
                        <span className="font-medium text-brand-black">{l.productName}</span>
                        <span className="block text-[12px] text-brand-text/60">{l.productType}</span>
                      </td>
                      <td className="py-2 pr-3">{l.sizeLabel}</td>
                      <td className="py-2 text-right tabular-nums">{l.quantity}</td>
                      <td className="py-2 text-right tabular-nums">{rupees(l.unitPricePaise)}</td>
                      <td className="py-2 text-right tabular-nums">{rupees(l.lineTotalPaise)}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot className="text-[13.5px]">
                  <tr>
                    <th scope="row" colSpan={4} className="pt-3 text-right font-normal text-brand-text/70">Subtotal</th>
                    <td className="pt-3 text-right tabular-nums">{rupees(order.subtotalPaise)}</td>
                  </tr>
                  <tr>
                    <th scope="row" colSpan={4} className="text-right font-normal text-brand-text/70">Delivery</th>
                    <td className="text-right tabular-nums">{order.deliveryPaise === 0 ? "Free" : rupees(order.deliveryPaise)}</td>
                  </tr>
                  <tr>
                    <th scope="row" colSpan={4} className="pt-1 text-right font-semibold">Total</th>
                    <td className="pt-1 text-right font-semibold tabular-nums">{rupees(order.totalPaise)}</td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </Panel>

          <Panel icon={order.channel === "online" ? <CreditCard aria-hidden="true" className="size-4" /> : <MessageCircle aria-hidden="true" className="size-4" />} title="Payment" id="payment">
            <PaymentRecord order={order} />
          </Panel>

          <Panel icon={<Truck aria-hidden="true" className="size-4" />} title="Courier" id="courier">
            {order.shipment ? (
              <Facts
                rows={[
                  ["Courier", order.shipment.courier],
                  ["Tracking number", <span key="t" className="font-mono">{order.shipment.trackingNumber}</span>],
                  ...(order.shipment.trackingUrl
                    ? ([["Tracking link", <a key="u" href={order.shipment.trackingUrl} target="_blank" rel="noopener noreferrer" className={LINK}>Open courier tracking<span className="sr-only"> (opens in a new tab)</span></a>]] as [string, ReactNode][])
                    : []),
                  ["Dispatched", calendarDate(order.shipment.dispatchDate)],
                  ["Estimated delivery", order.shipment.estimatedDeliveryDate ? calendarDate(order.shipment.estimatedDeliveryDate) : "Not given"],
                ]}
              />
            ) : (
              <p className="text-[13.5px] text-brand-text/65">No courier details yet. They are added when the order is shipped.</p>
            )}
          </Panel>

          <Panel icon={<RotateCcw aria-hidden="true" className="size-4" />} title="Returns and refund requests" id="returns">
            <ReturnsList order={order} requests={requests} />
          </Panel>

          <Panel icon={<History aria-hidden="true" className="size-4" />} title="History" id="history">
            <HistoryList entries={history} />
          </Panel>
        </div>

        <div className="space-y-5">
          <Panel icon={<ClipboardList aria-hidden="true" className="size-4" />} title="Actions" id="actions">
            <OrderActions
              orderId={order.id}
              version={order.version}
              channel={order.channel}
              status={order.orderStatus}
              transitions={allowedAdminTransitions(order)}
              shipment={order.shipment}
              shipmentEditable={SHIPMENT_EDITABLE.includes(order.orderStatus)}
              canRecordOfflinePayment={order.channel === "whatsapp" && FULFILMENT_STATUSES.includes(order.orderStatus) && order.paymentStatus === "PENDING" && !order.offlinePayment}
              refundablePaise={refundable > 0 ? refundable : null}
              today={todayInIndia()}
            />
          </Panel>

          <Panel icon={<User aria-hidden="true" className="size-4" />} title="Customer" id="customer">
            <Facts
              rows={[
                ["Name", c.name],
                ["Mobile", <a key="m" href={`tel:+91${c.phone}`} className={LINK}>+91 {c.phone}</a>],
                ["Email", c.email ? <a key="e" href={`mailto:${c.email}`} className={LINK}>{c.email}</a> : "Not given"],
              ]}
            />
            <Link href={`/admin/customers/${order.customerId}`} className={`mt-3 inline-block text-[13px] ${LINK}`}>
              Customer order history →
            </Link>
          </Panel>

          <Panel icon={<MapPin aria-hidden="true" className="size-4" />} title="Delivery address" id="address">
            <address className="text-[13.5px] leading-relaxed not-italic">
              {c.name}
              <br />
              {c.addressLine1}
              {c.addressLine2 ? (
                <>
                  <br />
                  {c.addressLine2}
                </>
              ) : null}
              <br />
              {c.city}, {c.state} – {c.pincode}
            </address>
          </Panel>
        </div>
      </div>
    </div>
  );
}
