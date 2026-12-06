import Image from "next/image";
import type { ReactNode } from "react";
import { formatInr } from "@/data/products";
import { CONTACT, STORE_NAME } from "@/data/store";
import { BRAND_ASSETS, getAssetUrl } from "@/lib/assets";
import type { PaymentReceipt } from "@/lib/orders/receipt";
import "./receipt-print.css";

const logo = BRAND_ASSETS.logo;
const inr = (paise: number) => formatInr(paise / 100);

/** Date and time in India, e.g. "6 Dec 2026, 2:35 pm IST". */
const IST = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit", hour12: true });
export const formatIst = (iso: string) => `${IST.format(new Date(iso))} IST`;

const STATUS_STAMP: Record<PaymentReceipt["paymentStatus"], { label: string; tone: string }> = {
  PAID: { label: "Paid", tone: "border-[#4f7a4a] text-[#2f5a2b] bg-[#eef6ec]" },
  PARTIALLY_REFUNDED: { label: "Paid · Partly refunded", tone: "border-[#a07a33] text-[#6d5121] bg-[#fbf4e4]" },
  REFUNDED: { label: "Refunded", tone: "border-[#8a8a85] text-[#4a4a46] bg-[#f2f1ee]" },
};

function Label({ children }: { children: ReactNode }) {
  return <p className="text-[10.5px] font-semibold tracking-[0.16em] text-brand-text/55 uppercase">{children}</p>;
}

function Meta({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-[10.5px] font-semibold tracking-[0.16em] text-brand-text/55 uppercase">{label}</dt>
      <dd className="mt-1 text-[14px] font-medium break-words text-brand-black tabular-nums">{value}</dd>
    </div>
  );
}

/**
 * The printable receipt document (Server Component, no client JavaScript).
 * Rendered only for a receipt built by buildPaymentReceipt (server-verified payment).
 */
export function PaymentReceiptDocument({ receipt }: { receipt: PaymentReceipt }) {
  const stamp = STATUS_STAMP[receipt.paymentStatus];
  return (
    <article
      aria-labelledby="receipt-title"
      className="relative overflow-hidden rounded-[24px] border border-brand-gold/40 bg-brand-ivory shadow-[0_24px_60px_-36px_rgba(60,45,20,0.45)]"
      data-receipt-document
    >
      {/* Gold rule along the top edge. */}
      <div aria-hidden="true" className="h-1.5 bg-[linear-gradient(90deg,#c6a76a,#e4cf9e_50%,#c6a76a)]" />

      <div className="px-5 py-7 sm:px-10 sm:py-10">
        {/* Brand and status */}
        <header className="flex flex-wrap items-start justify-between gap-5 border-b border-brand-gold/30 pb-6">
          <div className="flex items-center gap-4">
            <Image
              src={getAssetUrl(logo.key)}
              alt={`${STORE_NAME} logo`}
              width={logo.width}
              height={logo.height}
              sizes="64px"
              quality={85}
              className="h-[86px] w-auto mix-blend-multiply"
              data-receipt-logo
            />
            <div>
              <p className="font-serif text-[26px] leading-none font-semibold tracking-[0.01em] text-brand-black sm:text-[30px]">{STORE_NAME}</p>
              <h1 id="receipt-title" className="mt-2 text-[11.5px] font-semibold tracking-[0.28em] text-[#8C6D37] uppercase">
                Payment receipt
              </h1>
            </div>
          </div>
          <p className={`inline-flex items-center rounded-full border-2 px-4 py-1.5 text-[13px] font-bold tracking-[0.18em] uppercase ${stamp.tone}`} data-receipt-status={receipt.paymentStatus}>
            {stamp.label}
          </p>
        </header>

        {/* Reference details */}
        {/* Two columns at most: references stay on one line (never split mid-ID). */}
        <dl className="grid grid-cols-1 gap-x-8 gap-y-4 border-b border-brand-gold/30 py-6 min-[420px]:grid-cols-2">
          <Meta label="Receipt number" value={receipt.receiptNumber} />
          <Meta label="Order ID" value={receipt.orderId} />
          <Meta label="Order date" value={formatIst(receipt.orderedAt)} />
          <Meta label="Payment date" value={formatIst(receipt.paidAt)} />
        </dl>

        {/* Customer and payment */}
        <div className="grid gap-6 border-b border-brand-gold/30 py-6 sm:grid-cols-2">
          <section aria-labelledby="receipt-billed-to">
            <Label>
              <span id="receipt-billed-to">Billed to</span>
            </Label>
            <address className="mt-2 text-[14px] leading-relaxed text-brand-text/90 not-italic">
              <strong className="font-semibold text-brand-black">{receipt.customer.name}</strong>
              {receipt.customer.addressLines.map((l) => (
                <span key={l} className="block">
                  {l}
                </span>
              ))}
              <span className="mt-1 block">{receipt.customer.phone}</span>
              <span className="block break-all">{receipt.customer.email}</span>
            </address>
          </section>
          <section aria-labelledby="receipt-payment">
            <Label>
              <span id="receipt-payment">Payment</span>
            </Label>
            <dl className="mt-2 space-y-1.5 text-[14px] text-brand-text/90">
              <div className="flex flex-wrap justify-between gap-x-4">
                <dt className="text-brand-text/70">Method</dt>
                <dd className="font-medium text-brand-black">{receipt.paymentMethod}</dd>
              </div>
              <div className="flex flex-wrap justify-between gap-x-4">
                <dt className="text-brand-text/70">Razorpay payment ID</dt>
                <dd className="font-mono text-[13px] break-all text-brand-black" data-receipt-payment-id>
                  {receipt.paymentReference}
                </dd>
              </div>
              <div className="flex flex-wrap justify-between gap-x-4">
                <dt className="text-brand-text/70">Amount paid</dt>
                <dd className="font-semibold text-brand-black tabular-nums">{inr(receipt.totalPaidPaise)}</dd>
              </div>
              {receipt.refundedPaise > 0 ? (
                <div className="flex flex-wrap justify-between gap-x-4" data-receipt-refunded>
                  <dt className="text-brand-text/70">Refunded</dt>
                  <dd className="font-semibold text-[#9a3b2b] tabular-nums">− {inr(receipt.refundedPaise)}</dd>
                </div>
              ) : null}
            </dl>
          </section>
        </div>

        {/* Items */}
        <section aria-labelledby="receipt-items" className="py-6">
          <h2 id="receipt-items" className="sr-only">
            Items
          </h2>
          <div className="hidden grid-cols-[minmax(0,1fr)_4rem_7rem_7rem] gap-3 border-b border-brand-gold/30 pb-2 text-[10.5px] font-semibold tracking-[0.16em] text-brand-text/55 uppercase sm:grid" aria-hidden="true">
            <span>Product</span>
            <span className="text-center">Qty</span>
            <span className="text-right">Unit price</span>
            <span className="text-right">Amount</span>
          </div>
          <ul className="divide-y divide-brand-gold/20">
            {receipt.lines.map((l, i) => (
              <li key={i} className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-1 py-3.5 sm:grid-cols-[minmax(0,1fr)_4rem_7rem_7rem] sm:items-center" data-receipt-line>
                <div className="min-w-0">
                  <p className="text-[14.5px] font-semibold text-brand-black">{l.productName}</p>
                  {l.detail ? <p className="text-[12.5px] text-brand-text/65">{l.detail}</p> : null}
                </div>
                <p className="col-start-1 text-[13px] text-brand-text/75 sm:col-start-auto sm:text-center sm:text-[14px] sm:text-brand-text tabular-nums">
                  <span className="sm:hidden">Qty </span>
                  {l.quantity}
                  <span className="sm:hidden">
                    {" "}
                    × {inr(l.unitPricePaise)}
                  </span>
                </p>
                <p className="hidden text-right text-[14px] tabular-nums sm:block">{inr(l.unitPricePaise)}</p>
                <p className="col-start-2 row-span-2 row-start-1 self-center text-right text-[14.5px] font-semibold text-brand-black tabular-nums sm:col-start-auto sm:row-span-1 sm:row-start-auto">
                  {inr(l.lineTotalPaise)}
                </p>
              </li>
            ))}
          </ul>

          <dl className="mt-2 ml-auto max-w-sm space-y-2 border-t border-brand-gold/30 pt-4 text-[14.5px]">
            <div className="flex justify-between">
              <dt className="text-brand-text/75">Subtotal</dt>
              <dd className="tabular-nums">{inr(receipt.subtotalPaise)}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-brand-text/75">Delivery</dt>
              <dd className="tabular-nums" data-receipt-delivery>
                {inr(receipt.deliveryPaise)}
                {receipt.deliveryPaise === 0 ? <span className="ml-1.5 text-[12.5px] text-[#4f7a4a]">(Free)</span> : null}
              </dd>
            </div>
            <div className="flex items-baseline justify-between border-t border-brand-gold/40 pt-3 font-semibold text-brand-black">
              <dt>Total paid</dt>
              <dd className="font-serif text-[24px] tabular-nums" data-receipt-total>
                {inr(receipt.totalPaidPaise)}
              </dd>
            </div>
          </dl>
        </section>

        {/* Seller and note */}
        <footer className="grid gap-4 border-t border-brand-gold/30 pt-6 text-[12.5px] leading-relaxed text-brand-text/70 sm:grid-cols-[minmax(0,1fr)_auto]">
          <div>
            <p className="font-semibold text-brand-black">{STORE_NAME}</p>
            <p>{CONTACT.addressLines.join(" ")}</p>
            <p>
              {CONTACT.phone} · {CONTACT.email}
            </p>
          </div>
          <p className="max-w-xs sm:text-right">
            Computer-generated payment receipt for a payment confirmed by Razorpay. It is not a tax invoice. Thank you for choosing {STORE_NAME}.
          </p>
        </footer>
      </div>
    </article>
  );
}
