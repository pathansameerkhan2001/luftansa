import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CheckCircle2, Clock, FileText, Info, XCircle } from "lucide-react";
import type { ReactNode } from "react";
import { ConfirmationRefresher } from "@/components/checkout/ConfirmationRefresher";
import { Breadcrumbs, PageFrame } from "@/components/layout/PageHeader";
import { formatInr } from "@/data/products";
import { CONTACT, STORE_NAME } from "@/data/store";
import { buildPaymentReceipt } from "@/lib/orders/receipt";
import { idempotencyKeySchema, isPaidLike, orderIdSchema, type OrderItem } from "@/lib/orders/schemas";
import { getOrdersService } from "@/lib/orders/server";
import { BUY_NOW_HREF } from "@/lib/routes";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: `Order status | ${STORE_NAME}`,
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

const FOCUS = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-gold";

function Hero({ icon, tone, title, children }: { icon: ReactNode; tone: string; title: string; children: ReactNode }) {
  return (
    <div className="text-center">
      <span className={`mx-auto inline-flex size-16 items-center justify-center rounded-full ${tone}`}>{icon}</span>
      <h1 className="mt-4 font-serif text-[34px] leading-tight font-semibold text-brand-black italic sm:text-[42px]">{title}</h1>
      <div className="mx-auto mt-3 max-w-xl text-[15px] leading-relaxed text-brand-text/80">{children}</div>
    </div>
  );
}

function Status({ order, receiptHref, buyNow }: { order: OrderItem; receiptHref?: string; buyNow: boolean }) {
  const checkoutHref = buyNow ? BUY_NOW_HREF : "/checkout";
  const ref = <strong className="font-semibold text-brand-black">{order.id}</strong>;
  if (order.channel === "whatsapp" && !isPaidLike(order.paymentStatus) && order.orderStatus !== "CANCELLED") {
    // An order placed on WhatsApp before ordering moved fully online (no new ones are created).
    return (
      <Hero icon={<Info aria-hidden="true" className="size-8" strokeWidth={1.6} />} tone="bg-brand-cream text-[#7a5a2b]" title="Order not paid online">
        <p>
          Order {ref} was placed with our team before online-only ordering and has not been paid on this website. Our team will
          contact you about it. To place a new order, add your fragrances to your bag and pay securely online.
        </p>
        <Link href="/perfumes" className={`mt-5 inline-flex h-12 items-center justify-center rounded-xl bg-brand-black px-6 text-[15px] font-semibold text-white hover:bg-brand-text ${FOCUS}`}>
          Shop online
        </Link>
      </Hero>
    );
  }
  if (order.orderStatus !== "CANCELLED" && isPaidLike(order.paymentStatus)) {
    return (
      <Hero icon={<CheckCircle2 aria-hidden="true" className="size-8" strokeWidth={1.6} />} tone="bg-[#e7f3e3] text-[#2f5a2b]" title="Thank you, your order is confirmed">
        <p>
          We have received your payment for order {ref}. Please keep this reference for your records. Our team will contact you on
          +91 {order.customer.phone} with delivery updates.
        </p>
        {receiptHref ? (
          <Link
            href={receiptHref}
            className={`mt-5 inline-flex h-12 items-center justify-center gap-2 rounded-xl bg-brand-black px-6 text-[15px] font-semibold text-white hover:bg-brand-text ${FOCUS}`}
            data-receipt-link
          >
            <FileText aria-hidden="true" className="size-[18px]" strokeWidth={1.75} />
            View &amp; print receipt
          </Link>
        ) : null}
      </Hero>
    );
  }
  if (order.orderStatus === "PAYMENT_FAILED") {
    return (
      <Hero icon={<XCircle aria-hidden="true" className="size-8" strokeWidth={1.6} />} tone="bg-[#fbeee9] text-[#9a3b2b]" title="Payment not completed">
        <p>
          The payment for order {ref} did not go through{order.lastPaymentError?.description ? `: ${order.lastPaymentError.description}` : "."} If money was
          debited, it is refunded automatically by your bank. You can try again{buyNow ? " now" : " from your bag"}.
        </p>
        <Link href={checkoutHref} className={`mt-5 inline-flex h-12 items-center justify-center rounded-xl bg-brand-black px-6 text-[15px] font-semibold text-white hover:bg-brand-text ${FOCUS}`}>
          Try again
        </Link>
      </Hero>
    );
  }
  if (order.orderStatus === "CANCELLED") {
    return (
      <Hero icon={<XCircle aria-hidden="true" className="size-8" strokeWidth={1.6} />} tone="bg-brand-cream text-brand-text" title="Order cancelled">
        <p>Order {ref} was cancelled. Please contact us if you have any questions.</p>
      </Hero>
    );
  }
  return (
    <Hero icon={<Clock aria-hidden="true" className="size-8" strokeWidth={1.6} />} tone="bg-brand-cream text-[#7a5a2b]" title="Confirming your payment…">
      <p>
        We are waiting for confirmation of your payment for order {ref} from Razorpay. This usually takes a few seconds and this page
        updates automatically. If you closed the payment window without paying, nothing was charged.
      </p>
      <Link href={checkoutHref} className={`mt-4 inline-flex text-[13.5px] font-medium text-brand-black underline decoration-brand-gold underline-offset-4 ${FOCUS}`}>
        Back to checkout
      </Link>
    </Hero>
  );
}

/** /checkout/confirmation/[orderId]?k=<checkout key>: server-verified order status (no payment state is trusted from the browser). */
export default async function ConfirmationPage({ params, searchParams }: { params: Promise<{ orderId: string }>; searchParams: Promise<{ k?: string; from?: string }> }) {
  const { orderId } = await params;
  const { k, from } = await searchParams;
  if (!orderIdSchema.safeParse(orderId).success || !idempotencyKeySchema.safeParse(k).success) notFound();

  const orders = getOrdersService();
  if (!orders) {
    return (
      <PageFrame width="max-w-3xl">
        <p className="mt-16 text-center text-[15px] text-brand-text/80">
          Order status is temporarily unavailable. Your reference is <strong>{orderId}</strong>. Contact us on {CONTACT.phone} for help.
        </p>
      </PageFrame>
    );
  }
  const order = await orders.getForCustomer(orderId, k!);
  if (!order) notFound();

  const paid = isPaidLike(order.paymentStatus);
  const pending = order.channel === "online" && order.orderStatus === "PENDING_PAYMENT";
  const c = order.customer;
  // Receipt only for a server-verified Razorpay payment (never for WhatsApp, pending, failed or cancelled orders).
  const receiptHref = buildPaymentReceipt(order).ok ? `/checkout/confirmation/${order.id}/receipt?k=${encodeURIComponent(k!)}` : undefined;

  return (
    <PageFrame width="max-w-3xl">
      <Breadcrumbs crumbs={[{ label: "Order status" }]} />
      <ConfirmationRefresher pending={pending} paid={paid} checkoutKey={k!} />
      <div className="mt-10" aria-live="polite">
        <Status order={order} receiptHref={receiptHref} buyNow={from === "buy-now"} />
      </div>

      <section aria-labelledby="order-details" className="mt-10 rounded-[24px] border border-brand-gold/35 bg-white/85 p-5 sm:p-7">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="order-details" className="font-serif text-[24px] font-semibold text-brand-black">
            Order details
          </h2>
          <p className="text-[13px] text-brand-text/65">Reference {order.id}</p>
        </div>
        <ul className="mt-3 divide-y divide-brand-gold/20">
          {order.items.map((l) => (
            <li key={`${l.productId}:${l.variantId}`} className="flex items-start justify-between gap-3 py-3 text-[14px]">
              <div className="min-w-0">
                <p className="font-semibold text-brand-black">{l.productName}</p>
                <p className="text-[12.5px] text-brand-text/70">
                  {l.productType} · {l.sizeLabel} × {l.quantity}
                </p>
              </div>
              <p className="shrink-0 font-medium tabular-nums">{formatInr(l.lineTotalPaise / 100)}</p>
            </li>
          ))}
        </ul>
        <dl className="mt-2 space-y-2 border-t border-brand-gold/25 pt-4 text-[14.5px]">
          <div className="flex justify-between">
            <dt className="text-brand-text/75">Subtotal</dt>
            <dd className="tabular-nums">{formatInr(order.subtotalPaise / 100)}</dd>
          </div>
          <div className="flex justify-between">
            <dt className="text-brand-text/75">Delivery</dt>
            <dd className="text-[#4f7a4a]">{order.deliveryPaise === 0 ? "Free" : formatInr(order.deliveryPaise / 100)}</dd>
          </div>
          <div className="flex justify-between font-semibold text-brand-black">
            <dt>{paid ? "Total paid" : "Total"}</dt>
            <dd className="text-[18px] tabular-nums">{formatInr(order.totalPaise / 100)}</dd>
          </div>
        </dl>
        <div className="mt-6 grid gap-5 border-t border-brand-gold/25 pt-5 text-[14px] sm:grid-cols-2">
          <div>
            <h3 className="text-[12px] font-semibold tracking-[0.12em] text-brand-text/60 uppercase">Delivery address</h3>
            <address className="mt-2 leading-relaxed text-brand-text/85 not-italic">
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
          </div>
          <div>
            <h3 className="text-[12px] font-semibold tracking-[0.12em] text-brand-text/60 uppercase">Payment</h3>
            <p className="mt-2 leading-relaxed text-brand-text/85">
              {paid && order.channel === "whatsapp" ? "Paid (recorded by our team)" : paid ? `Paid online${order.paymentMethod ? ` (${order.paymentMethod})` : ""}` : "Online payment not completed"}
              {paid && order.razorpayPaymentId ? (
                <>
                  <br />
                  <span className="text-[12.5px] text-brand-text/60">Payment ID {order.razorpayPaymentId}</span>
                </>
              ) : null}
            </p>
          </div>
        </div>
      </section>

      <p className="mt-6 text-center text-[13px] text-brand-text/70">
        Questions about your order? WhatsApp or call us on {CONTACT.phone}.{" "}
        <Link href="/perfumes" className={`font-medium text-brand-black underline decoration-brand-gold underline-offset-4 ${FOCUS}`}>
          Continue shopping
        </Link>
      </p>
    </PageFrame>
  );
}
