import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { FileX2 } from "lucide-react";
import { Breadcrumbs, PageFrame } from "@/components/layout/PageHeader";
import { PaymentReceiptDocument } from "@/components/receipt/PaymentReceiptDocument";
import { PrintReceiptButton } from "@/components/receipt/PrintReceiptButton";
import { CONTACT, STORE_NAME } from "@/data/store";
import { buildPaymentReceipt, NO_RECEIPT_MESSAGE } from "@/lib/orders/receipt";
import { idempotencyKeySchema, orderIdSchema } from "@/lib/orders/schemas";
import { getOrdersService } from "@/lib/orders/server";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: `Payment receipt | ${STORE_NAME}`,
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

const FOCUS = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-gold";

/**
 * /checkout/confirmation/[orderId]/receipt?k=<checkout key>: the branded
 * payment receipt. Same access as the order status page (only the browser
 * that placed the order holds the key). The order is read on the server and
 * a receipt is shown only for a payment the server verified with Razorpay
 * (see buildPaymentReceipt); nothing from the browser is trusted.
 */
export default async function ReceiptPage({ params, searchParams }: { params: Promise<{ orderId: string }>; searchParams: Promise<{ k?: string }> }) {
  const { orderId } = await params;
  const { k } = await searchParams;
  if (!orderIdSchema.safeParse(orderId).success || !idempotencyKeySchema.safeParse(k).success) notFound();

  const orders = getOrdersService();
  if (!orders) {
    return (
      <PageFrame width="max-w-3xl">
        <p className="mt-16 text-center text-[15px] text-brand-text/80">
          Receipts are temporarily unavailable. Your order reference is <strong>{orderId}</strong>. Contact us on {CONTACT.phone} for help.
        </p>
      </PageFrame>
    );
  }
  const order = await orders.getForCustomer(orderId, k!);
  if (!order) notFound();

  const statusHref = `/checkout/confirmation/${order.id}?k=${encodeURIComponent(k!)}`;
  const result = buildPaymentReceipt(order);

  return (
    <PageFrame width="max-w-4xl">
      <div data-receipt-page={result.ok ? "receipt" : "none"}>
        <div data-receipt-noprint>
          <Breadcrumbs crumbs={[{ label: "Order status", href: statusHref }, { label: "Payment receipt" }]} />
        </div>

        {result.ok ? (
          <>
            <div className="mt-6 mb-6 flex flex-wrap items-center justify-between gap-4" data-receipt-noprint>
              <p className="max-w-md text-[13.5px] leading-relaxed text-brand-text/75">
                Keep this receipt for your records. To download it, choose <strong className="font-semibold">Save as PDF</strong> as the printer.
              </p>
              <PrintReceiptButton />
            </div>
            <PaymentReceiptDocument receipt={result.receipt} />
          </>
        ) : (
          <div className="mx-auto mt-12 max-w-xl text-center" data-receipt-unavailable={result.reason}>
            <span className="mx-auto inline-flex size-16 items-center justify-center rounded-full bg-brand-ivory text-[#7a5a2b] ring-1 ring-brand-gold/40">
              <FileX2 aria-hidden="true" className="size-8" strokeWidth={1.5} />
            </span>
            <h1 className="mt-4 font-serif text-[30px] leading-tight font-semibold text-brand-black sm:text-[36px]">{NO_RECEIPT_MESSAGE[result.reason].title}</h1>
            <p className="mt-3 text-[15px] leading-relaxed text-brand-text/80">{NO_RECEIPT_MESSAGE[result.reason].body}</p>
            <p className="mt-2 text-[13px] text-brand-text/65">Order reference {order.id}</p>
            <Link href={statusHref} className={`mt-6 inline-flex h-12 items-center justify-center rounded-xl bg-brand-black px-6 text-[15px] font-semibold text-white hover:bg-brand-text ${FOCUS}`}>
              View order status
            </Link>
          </div>
        )}

        <p className="mt-8 text-center text-[13px] text-brand-text/70" data-receipt-noprint>
          Questions about a payment? WhatsApp or call us on {CONTACT.phone}.
        </p>
      </div>
    </PageFrame>
  );
}
