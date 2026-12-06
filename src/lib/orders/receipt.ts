/**
 * Payment receipt for online (Razorpay) orders (pure, no I/O).
 *
 * A receipt is built only from facts the SERVER verified: `paymentStatus`,
 * `razorpayPaymentId`, `paymentMethod` and `paidAt` are written exclusively by
 * OrdersService.markPaid, which runs only after the Razorpay signature was
 * checked and Razorpay itself reported the payment as captured for the stored
 * amount (/api/checkout/verify) or a signed webhook delivered it. Nothing the
 * browser reports can set them, so nothing the browser reports can produce a
 * receipt.
 *
 * Never a receipt for: pending, failed, cancelled or mismatched payments, or
 * WhatsApp orders (their payments are recorded offline by an admin and are not
 * Razorpay payments). No database change: the receipt number is derived from
 * the order ID (one receipt per order, stable across views).
 *
 * Only customer-facing fields are copied: never the access/request hashes, the
 * Razorpay order ID, stock records, admin notes or payment-attention flags.
 */
import { FULFILMENT_STATUSES } from "./lifecycle";
import { isPaidLike, type OrderItem, type PaymentStatus } from "./schemas";

export interface ReceiptLine {
  productName: string;
  /** e.g. "Perfume · 50 ml" */
  detail: string;
  quantity: number;
  unitPricePaise: number;
  lineTotalPaise: number;
}

export interface PaymentReceipt {
  receiptNumber: string;
  orderId: string;
  /** ISO times (formatted for India by the page). */
  orderedAt: string;
  paidAt: string;
  customer: { name: string; phone: string; email: string; addressLines: string[] };
  lines: ReceiptLine[];
  subtotalPaise: number;
  deliveryPaise: number;
  /** Equals the captured payment amount (markPaid refuses any other amount). */
  totalPaidPaise: number;
  currency: "INR";
  paymentMethod: string;
  /** Razorpay payment ID (pay_…), the customer's payment reference. */
  paymentReference: string;
  /** Payment state shown on the receipt: always PAID-like (refunds from signed webhooks are shown, never hidden). */
  paymentStatus: Extract<PaymentStatus, "PAID" | "PARTIALLY_REFUNDED" | "REFUNDED">;
  refundedPaise: number;
}

/** Why no receipt is shown (for the page message and tests). */
export type NoReceiptReason =
  | "whatsapp_order" // WhatsApp orders are confirmed and paid offline: no Razorpay receipt
  | "payment_pending" // not (yet) verified as captured
  | "payment_failed"
  | "order_cancelled"
  | "payment_unverified"; // inconsistent record: paid-like without the verified Razorpay facts

export type ReceiptResult = { ok: true; receipt: PaymentReceipt } | { ok: false; reason: NoReceiptReason };

/** LF20261205-ABCDEFGHJK → LFR-20261205-ABCDEFGHJK */
export const receiptNumberFor = (orderId: string) => `LFR-${orderId.slice(2)}`;

/** Razorpay `method` values → labels. Unknown methods are shown generically, never guessed. */
const METHOD_LABEL: Readonly<Record<string, string>> = {
  upi: "UPI",
  card: "Card",
  netbanking: "Net banking",
  wallet: "Wallet",
  emi: "EMI",
  cardless_emi: "Cardless EMI",
  paylater: "Pay later",
};
export const paymentMethodLabel = (method: string | undefined) =>
  `${(method && METHOD_LABEL[method.toLowerCase()]) || "Online payment"} via Razorpay`;

const PAYMENT_ID = /^pay_[A-Za-z0-9]{6,40}$/;

export function buildPaymentReceipt(order: OrderItem): ReceiptResult {
  if (order.channel !== "online" || order.offlinePayment) return { ok: false, reason: "whatsapp_order" };
  if (order.orderStatus === "CANCELLED") return { ok: false, reason: "order_cancelled" };
  if (order.orderStatus === "PAYMENT_FAILED" || order.paymentStatus === "FAILED") return { ok: false, reason: "payment_failed" };
  if (!isPaidLike(order.paymentStatus)) return { ok: false, reason: "payment_pending" };
  // Paid-like must come with the verified Razorpay facts and a confirmed (fulfilment) status.
  if (
    !order.razorpayOrderId ||
    !order.razorpayPaymentId ||
    !PAYMENT_ID.test(order.razorpayPaymentId) ||
    !order.paidAt ||
    !FULFILMENT_STATUSES.includes(order.orderStatus)
  ) {
    return { ok: false, reason: "payment_unverified" };
  }

  const c = order.customer;
  return {
    ok: true,
    receipt: {
      receiptNumber: receiptNumberFor(order.id),
      orderId: order.id,
      orderedAt: order.createdAt,
      paidAt: order.paidAt,
      customer: {
        name: c.name,
        phone: `+91 ${c.phone.slice(0, 5)} ${c.phone.slice(5)}`,
        email: c.email,
        addressLines: [c.addressLine1, c.addressLine2, `${c.city}, ${c.state} – ${c.pincode}`].filter((l): l is string => Boolean(l)),
      },
      lines: order.items.map((l) => ({
        productName: l.productName,
        detail: [l.productType, l.sizeLabel].filter(Boolean).join(" · "),
        quantity: l.quantity,
        unitPricePaise: l.unitPricePaise,
        lineTotalPaise: l.lineTotalPaise,
      })),
      subtotalPaise: order.subtotalPaise,
      deliveryPaise: order.deliveryPaise,
      totalPaidPaise: order.totalPaise,
      currency: order.currency,
      paymentMethod: paymentMethodLabel(order.paymentMethod),
      paymentReference: order.razorpayPaymentId,
      paymentStatus: order.paymentStatus as PaymentReceipt["paymentStatus"],
      refundedPaise: order.refundedPaise,
    },
  };
}

/** Customer-facing explanation when there is no receipt. */
export const NO_RECEIPT_MESSAGE: Record<NoReceiptReason, { title: string; body: string }> = {
  whatsapp_order: {
    title: "No online payment receipt for WhatsApp orders",
    body: "This order was placed on WhatsApp. Our team confirms payment and delivery with you directly, so no Razorpay payment receipt is issued for it.",
  },
  payment_pending: {
    title: "Your payment is not confirmed yet",
    body: "A receipt is available once Razorpay confirms your payment. This usually takes a few seconds: check your order status page. If you closed the payment window without paying, nothing was charged.",
  },
  payment_failed: {
    title: "Payment not completed",
    body: "The payment for this order did not go through, so there is no receipt. If money was debited, your bank refunds it automatically.",
  },
  order_cancelled: {
    title: "This order was cancelled",
    body: "No payment receipt is available for a cancelled order. Please contact us if you have any questions about a payment.",
  },
  payment_unverified: {
    title: "We could not confirm this payment",
    body: "We could not confirm the payment for this order, so no receipt is available. Our team reviews such payments; please contact us with your order reference.",
  },
};
