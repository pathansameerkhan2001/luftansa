/**
 * Server-safe building blocks for the admin order pages (no "use client": the
 * class constants must be real strings in Server Components).
 */
import { AlertTriangle, MessageCircle, CreditCard } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import {
  ORDER_STATUS_LABEL,
  PAYMENT_STATUS_LABEL,
  RETURN_REQUEST_STATUS_LABEL,
  type OrderItem,
  type OrderStatus,
  type PaymentStatus,
  type ReturnRequestStatus,
} from "@/lib/orders/schemas";

export const FOCUS = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-gold";
export const LINK = `font-medium text-brand-black underline decoration-brand-gold/70 underline-offset-4 hover:decoration-brand-black ${FOCUS}`;
export const INPUT_CLASS = `w-full rounded-xl border border-[#d9c79f] bg-white px-3 py-2 text-[14px] text-brand-black placeholder:text-brand-text/40 ${FOCUS}`;
export const BTN_PRIMARY_CLASS = `inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-brand-black px-4 text-[13.5px] font-semibold text-white transition-colors hover:bg-brand-text ${FOCUS}`;
export const BTN_SECONDARY_CLASS = `inline-flex h-10 items-center justify-center gap-2 rounded-xl border border-[#d9c79f] bg-white px-4 text-[13.5px] font-medium text-brand-black transition-colors hover:border-brand-black ${FOCUS}`;
export const PANEL = "rounded-2xl border border-[#e3d6bd] bg-white p-4 shadow-[0_1px_2px_rgba(0,0,0,0.03)] sm:p-6";
export const LABEL = "text-[11.5px] font-semibold tracking-[0.12em] text-brand-text/55 uppercase";

const TONES = {
  green: "bg-[#eef6ec] text-[#2f5f2a] ring-[#b9d4b3]",
  red: "bg-[#fbeeeb] text-[#8a2f22] ring-[#e2b4ab]",
  amber: "bg-[#fdf4e2] text-[#7a5a2b] ring-[#e5c98f]",
  blue: "bg-[#eef3f8] text-[#2c4a6b] ring-[#c3d3e4]",
  teal: "bg-[#eaf4f0] text-[#245a48] ring-[#b9d8cc]",
  grey: "bg-[#f1efea] text-brand-text/75 ring-[#ddd6c8]",
} as const;

const STATUS_TONE: Record<OrderStatus, keyof typeof TONES> = {
  PENDING_PAYMENT: "amber",
  WHATSAPP_ENQUIRY: "teal",
  CONFIRMED: "blue",
  PROCESSING: "blue",
  PACKED: "blue",
  SHIPPED: "blue",
  OUT_FOR_DELIVERY: "blue",
  DELIVERED: "green",
  CANCELLED: "grey",
  PAYMENT_FAILED: "red",
};
const PAYMENT_TONE: Record<PaymentStatus, keyof typeof TONES> = {
  PENDING: "amber",
  PAID: "green",
  FAILED: "red",
  REFUNDED: "grey",
  PARTIALLY_REFUNDED: "amber",
};
const RETURN_TONE: Record<ReturnRequestStatus, keyof typeof TONES> = { REQUESTED: "amber", APPROVED: "blue", REJECTED: "grey", COMPLETED: "green" };

export function Pill({ tone, children }: { tone: keyof typeof TONES; children: ReactNode }) {
  return <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11.5px] font-semibold whitespace-nowrap ring-1 ${TONES[tone]}`}>{children}</span>;
}
export const StatusPill = ({ status }: { status: OrderStatus }) => <Pill tone={STATUS_TONE[status]}>{ORDER_STATUS_LABEL[status]}</Pill>;
export const PaymentPill = ({ status }: { status: PaymentStatus }) => <Pill tone={PAYMENT_TONE[status]}>Payment: {PAYMENT_STATUS_LABEL[status]}</Pill>;
export const ReturnPill = ({ status }: { status: ReturnRequestStatus }) => <Pill tone={RETURN_TONE[status]}>{RETURN_REQUEST_STATUS_LABEL[status]}</Pill>;

/** Online (Razorpay) and WhatsApp orders are always labelled apart. */
export function ChannelBadge({ channel }: { channel: OrderItem["channel"] }) {
  return channel === "online" ? (
    <span className="inline-flex items-center gap-1 text-[12px] font-medium text-[#2c4a6b]">
      <CreditCard aria-hidden="true" className="size-3.5" strokeWidth={1.8} />
      Online · Razorpay
    </span>
  ) : (
    <span className="inline-flex items-center gap-1 text-[12px] font-medium text-[#245a48]">
      <MessageCircle aria-hidden="true" className="size-3.5" strokeWidth={1.8} />
      WhatsApp
    </span>
  );
}

const inrFormat = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2, minimumFractionDigits: 0 });
export const rupees = (paise: number) => inrFormat.format(paise / 100);
const dateTimeFormat = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" });
const dateFormat = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeZone: "Asia/Kolkata" });
export const dateTime = (iso: string) => dateTimeFormat.format(new Date(iso));
/** YYYY-MM-DD (a calendar date) → "5 Dec 2026". */
export const calendarDate = (day: string) => dateFormat.format(new Date(`${day}T12:00:00+05:30`));

/** Things an admin must act on (stock, payment and refund problems). */
export function attentionNotes(order: OrderItem): string[] {
  return [
    order.stockIssue,
    order.paymentAttention,
    order.paymentMismatch ? `Payment mismatch: ${order.paymentMismatch}` : undefined,
    order.extraPaymentIds?.length ? `Extra captured payment(s) to refund: ${order.extraPaymentIds.join(", ")}` : undefined,
  ].filter((n): n is string => Boolean(n));
}

export function AttentionBox({ notes }: { notes: string[] }) {
  if (notes.length === 0) return null;
  return (
    <div role="note" className="flex gap-2.5 rounded-xl bg-[#fdf4e2] p-3.5 text-[13.5px] text-[#6b4d22] ring-1 ring-[#e5c98f]">
      <AlertTriangle aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
      <ul className="space-y-1">
        {notes.map((n) => (
          <li key={n}>{n}</li>
        ))}
      </ul>
    </div>
  );
}

export function Notice({ tone = "info", children }: { tone?: "info" | "error"; children: ReactNode }) {
  return (
    <p
      role={tone === "error" ? "alert" : undefined}
      className={`rounded-2xl border p-5 text-[14px] ${tone === "error" ? "border-[#e2b8ab] bg-[#fbeee9] text-[#7d2f21]" : "border-[#e3d6bd] bg-[#fffdf8] text-brand-text/75"}`}
    >
      {children}
    </p>
  );
}

export function BackLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link href={href} className={`text-[13px] ${LINK}`}>
      ← {children}
    </Link>
  );
}
