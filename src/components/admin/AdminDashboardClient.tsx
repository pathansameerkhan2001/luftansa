"use client";

import { useState } from "react";
import Image from "next/image";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  Boxes,
  CheckCircle2,
  CircleAlert,
  CircleX,
  Clock,
  Cog,
  CreditCard,
  Database,
  EyeOff,
  FileText,
  History,
  ImageIcon,
  Lock,
  MessageCircle,
  Package,
  PackageCheck,
  RefreshCw,
  RotateCcw,
  Server,
  ShieldCheck,
  ShoppingCart,
  Sparkles,
  Users,
  XCircle,
} from "lucide-react";
import type {
  AdminDashboardData,
  DashboardActivityItem,
  DashboardRecentOrder,
  DashboardServiceStatus,
} from "@/lib/admin/dashboard";
import type { ServiceConnectivityState } from "@/lib/admin/system-status";
import {
  ORDER_STATUS_LABEL,
  PAYMENT_STATUS_LABEL,
  type OrderStatus,
  type PaymentStatus,
} from "@/lib/orders/schemas";

const inrFormat = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  maximumFractionDigits: 2,
  minimumFractionDigits: 0,
});
const istDateTimeFormat = new Intl.DateTimeFormat("en-IN", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Asia/Kolkata",
});
const istTimeFormat = new Intl.DateTimeFormat("en-IN", {
  timeStyle: "short",
  timeZone: "Asia/Kolkata",
});

const formatInr = (paise: number) => inrFormat.format(paise / 100);
const formatIstDateTime = (iso: string) => istDateTimeFormat.format(new Date(iso));
const formatIstTime = (iso: string) => istTimeFormat.format(new Date(iso));

const STATUS_PILL: Record<OrderStatus, string> = {
  PENDING_PAYMENT: "bg-[#fdf4e2] text-[#7a5a2b] ring-[#e5c98f]",
  WHATSAPP_ENQUIRY: "bg-[#eaf4f0] text-[#245a48] ring-[#b9d8cc]",
  CONFIRMED: "bg-[#eef3f8] text-[#2c4a6b] ring-[#c3d3e4]",
  PROCESSING: "bg-[#eef3f8] text-[#2c4a6b] ring-[#c3d3e4]",
  PACKED: "bg-[#eef3f8] text-[#2c4a6b] ring-[#c3d3e4]",
  SHIPPED: "bg-[#eef3f8] text-[#2c4a6b] ring-[#c3d3e4]",
  OUT_FOR_DELIVERY: "bg-[#eef3f8] text-[#2c4a6b] ring-[#c3d3e4]",
  DELIVERED: "bg-[#eef6ec] text-[#2f5f2a] ring-[#b9d4b3]",
  CANCELLED: "bg-[#f1efea] text-brand-text/75 ring-[#ddd6c8]",
  PAYMENT_FAILED: "bg-[#fbeeeb] text-[#8a2f22] ring-[#e2b4ab]",
};

const PAYMENT_PILL: Record<PaymentStatus, string> = {
  PENDING: "bg-[#fdf4e2] text-[#7a5a2b] ring-[#e5c98f]",
  PAID: "bg-[#eef6ec] text-[#2f5f2a] ring-[#b9d4b3]",
  FAILED: "bg-[#fbeeeb] text-[#8a2f22] ring-[#e2b4ab]",
  REFUNDED: "bg-[#f1efea] text-brand-text/75 ring-[#ddd6c8]",
  PARTIALLY_REFUNDED: "bg-[#fdf4e2] text-[#7a5a2b] ring-[#e5c98f]",
};

const SERVICE_STYLE: Record<
  ServiceConnectivityState,
  { badge: string; iconBg: string; BadgeIcon: typeof CheckCircle2 }
> = {
  operational: {
    badge: "bg-emerald-100/80 text-emerald-800 ring-1 ring-emerald-600/20",
    iconBg: "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-600/20",
    BadgeIcon: CheckCircle2,
  },
  connected: {
    badge: "bg-sky-100/80 text-sky-800 ring-1 ring-sky-600/20",
    iconBg: "bg-sky-50 text-sky-700 ring-1 ring-sky-600/20",
    BadgeIcon: CheckCircle2,
  },
  configuration_pending: {
    badge: "bg-amber-100/80 text-amber-800 ring-1 ring-amber-600/20",
    iconBg: "bg-amber-50 text-amber-700 ring-1 ring-amber-600/20",
    BadgeIcon: CircleAlert,
  },
  unavailable: {
    badge: "bg-rose-100/80 text-rose-800 ring-1 ring-rose-600/20",
    iconBg: "bg-rose-50 text-rose-700 ring-1 ring-rose-600/20",
    BadgeIcon: XCircle,
  },
};

const ACTION_LABELS: Record<string, string> = {
  "product.create": "Product created",
  "product.update": "Product updated",
  "product.delete": "Product deleted",
  "product.import": "Product imported",
  "product.import_rollback": "Import rolled back",
  "product_type.create": "Product type created",
  "product_type.update": "Product type updated",
  "product_type.delete": "Product type deleted",
  "order.status_change": "Order status updated",
  "order.shipment_update": "Shipment updated",
  "order.offline_payment": "Offline payment recorded",
  "order.refund_request": "Refund request recorded",
  "order.return_approved": "Return approved",
  "order.return_rejected": "Return rejected",
  "order.return_completed": "Return completed",
  "media.upload": "Media uploaded",
  "media.delete": "Media deleted",
  "media.register": "Media registered",
  "settings.returns_update": "Return policy updated",
};

function formatActionLabel(action: string): string {
  if (ACTION_LABELS[action]) return ACTION_LABELS[action];
  if (action.startsWith("cms.")) return `CMS ${action.slice(4).replace(/_/g, " ")}`;
  return action.replace(/[._]/g, " ").replace(/^\w/, (c) => c.toUpperCase());
}

function ActivityIcon({ action }: { action: string }) {
  if (action.startsWith("product")) return <Package aria-hidden="true" className="size-4" strokeWidth={1.75} />;
  if (action.startsWith("media")) return <ImageIcon aria-hidden="true" className="size-4" strokeWidth={1.75} />;
  if (action.includes("refund") || action.includes("return"))
    return <RotateCcw aria-hidden="true" className="size-4" strokeWidth={1.75} />;
  if (action.startsWith("order")) return <ShoppingCart aria-hidden="true" className="size-4" strokeWidth={1.75} />;
  return <FileText aria-hidden="true" className="size-4" strokeWidth={1.75} />;
}

function activityHref(item: DashboardActivityItem): string | null {
  const type = item.targetType.toUpperCase();
  if (type === "PRODUCT" || type === "PRODUCT_TYPE") return "/admin/products";
  if (type === "ORDER" && item.targetId) return `/admin/orders/${item.targetId}`;
  if (type === "MEDIA") return "/admin/media";
  if (type === "SETTINGS") return "/admin/returns";
  return null;
}

function ServiceIcon({ id }: { id: DashboardServiceStatus["id"] }) {
  switch (id) {
    case "database":
      return <Database aria-hidden="true" className="size-4.5" strokeWidth={1.8} />;
    case "storage":
      return <Server aria-hidden="true" className="size-4.5" strokeWidth={1.8} />;
    case "payments":
      return <CreditCard aria-hidden="true" className="size-4.5" strokeWidth={1.8} />;
    case "cognito":
      return <CheckCircle2 aria-hidden="true" className="size-4.5" strokeWidth={1.8} />;
    default:
      return <ShieldCheck aria-hidden="true" className="size-4.5" strokeWidth={1.8} />;
  }
}

interface MetricCardProps {
  label: string;
  value: number | null;
  available: boolean;
  loading: boolean;
  subtitle: string;
  href: string;
  cta: string;
  Icon: typeof Package;
  badge?: string;
}

function MetricCard({ label, value, available, loading, subtitle, href, cta, Icon, badge }: MetricCardProps) {
  return (
    <li
      data-admin-metric
      className="group relative flex flex-col justify-between rounded-2xl border border-[#e3d6bd] bg-[#fffdf8] p-5 shadow-[0_2px_8px_-2px_rgba(40,30,15,0.04)] transition-all hover:border-[#c6a76a]/65 hover:shadow-[0_4px_16px_-4px_rgba(198,167,106,0.16)]"
    >
      <div>
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex size-9 items-center justify-center rounded-xl bg-brand-cream text-brand-text/75 ring-1 ring-brand-gold/30 transition-colors group-hover:bg-[#161513] group-hover:text-[#c6a76a]">
            <Icon aria-hidden="true" className="size-4" strokeWidth={1.75} />
          </span>
          {badge ? (
            <span className="inline-flex items-center rounded-full border border-brand-gold/40 bg-brand-cream/85 px-2.5 py-0.5 text-[10.5px] font-semibold tracking-[0.06em] text-[#7a5a2b] uppercase">
              {badge}
            </span>
          ) : !available ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-amber-100/80 px-2.5 py-0.5 text-[10.5px] font-semibold tracking-[0.06em] text-amber-800 uppercase">
              Unavailable
            </span>
          ) : null}
        </div>
        <p className="mt-4 text-[13.5px] font-medium text-brand-text/80">{label}</p>
      </div>

      <div className="mt-3.5 border-t border-[#f0e6d2] pt-3">
        {loading ? (
          <div className="h-8 w-16 animate-pulse rounded-lg bg-[#ede2cc]" aria-label={`Loading ${label}`} />
        ) : available && value !== null ? (
          <p className="font-serif text-[32px] leading-none font-semibold text-brand-black lining-nums tabular-nums" data-metric-value>
            {value.toLocaleString("en-IN")}
          </p>
        ) : (
          <p className="font-serif text-[30px] leading-none font-semibold text-brand-text/35" aria-label={`${label} unavailable`}>
            —
          </p>
        )}
        <p className="mt-2 min-h-[1rem] text-[11.5px] leading-snug text-brand-text/65">{subtitle}</p>
        <Link
          href={href}
          className="mt-2.5 inline-flex items-center gap-1 text-[12px] font-semibold text-[#7a5a2b] transition-colors hover:text-brand-black focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-gold"
        >
          <span>{cta}</span>
          <ArrowRight aria-hidden="true" className="size-3" />
        </Link>
      </div>
    </li>
  );
}

function ListSkeleton({ rows = 4 }: { rows?: number }) {
  return (
    <ul className="divide-y divide-[#efe6d4]" aria-busy="true" aria-label="Loading records">
      {Array.from({ length: rows }).map((_, i) => (
        <li key={i} className="space-y-2 py-3.5">
          <div className="flex justify-between gap-4">
            <div className="h-4 w-36 animate-pulse rounded bg-[#ede2cc]" />
            <div className="h-4 w-20 animate-pulse rounded bg-[#ede2cc]" />
          </div>
          <div className="h-3.5 w-3/4 animate-pulse rounded bg-[#f4ebd8]" />
        </li>
      ))}
    </ul>
  );
}

function RecentOrderRow({ order }: { order: DashboardRecentOrder }) {
  return (
    <li className="py-3.5 first:pt-1 last:pb-1">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href={`/admin/orders/${order.id}`}
              className="font-mono text-[13px] font-semibold text-brand-black underline decoration-brand-gold/70 underline-offset-4 hover:decoration-brand-black"
            >
              {order.id}
            </Link>
            {order.channel === "online" ? (
              <span className="inline-flex items-center gap-1 text-[11.5px] font-medium text-[#2c4a6b]">
                <CreditCard aria-hidden="true" className="size-3" strokeWidth={1.8} />
                Online
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 text-[11.5px] font-medium text-[#245a48]">
                <MessageCircle aria-hidden="true" className="size-3" strokeWidth={1.8} />
                WhatsApp
              </span>
            )}
          </div>
          <p className="mt-1 truncate text-[13.5px] font-medium text-brand-black">
            {order.customerName} <span className="font-normal text-brand-text/65">· +91 {order.customerPhone}</span>
          </p>
          <p className="mt-0.5 text-[12px] text-brand-text/60" suppressHydrationWarning>
            {formatIstDateTime(order.createdAt)} · {order.itemCount} item{order.itemCount === 1 ? "" : "s"}
          </p>
        </div>

        <div className="flex flex-col items-end gap-1.5 text-right">
          <span className="text-[14px] font-semibold text-brand-black tabular-nums">{formatInr(order.totalPaise)}</span>
          <div className="flex flex-wrap justify-end gap-1">
            <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10.5px] font-semibold ring-1 ${STATUS_PILL[order.orderStatus]}`}>
              {ORDER_STATUS_LABEL[order.orderStatus]}
            </span>
            <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10.5px] font-semibold ring-1 ${PAYMENT_PILL[order.paymentStatus]}`}>
              {PAYMENT_STATUS_LABEL[order.paymentStatus]}
            </span>
          </div>
        </div>
      </div>
    </li>
  );
}

/** Fulfilment stages between Processing and Delivered (shown as chips under the order cards). */
const SECONDARY_ORDER_STATUSES: { status: OrderStatus; view: string; label: string }[] = [
  { status: "PACKED", view: "packed", label: "Packed" },
  { status: "SHIPPED", view: "shipped", label: "Shipped" },
  { status: "OUT_FOR_DELIVERY", view: "out-for-delivery", label: "Out for Delivery" },
];

function customerSubtitle(c: AdminDashboardData["customers"]): string {
  if (!c.available) return c.error || "Customer count unavailable";
  if (c.source === "profiles_and_orders")
    return `${c.customerProfiles} customer record${c.customerProfiles === 1 ? "" : "s"} + ${c.fromEarlierOrders} from earlier orders · one per mobile number`;
  if (c.source === "profiles_partial") return "Customer records only (earlier orders not yet counted)";
  return "One per mobile number, across Online & WhatsApp";
}

export function AdminDashboardClient({
  email,
  heroImageSrc,
  initialData,
}: {
  email: string;
  heroImageSrc?: string;
  initialData: AdminDashboardData;
}) {
  const [data, setData] = useState<AdminDashboardData>(initialData);
  const [refreshing, setRefreshing] = useState(false);
  const [refreshError, setRefreshError] = useState<string | null>(null);

  const handleRefresh = async () => {
    setRefreshing(true);
    setRefreshError(null);
    try {
      const res = await fetch("/api/admin/dashboard", { cache: "no-store" });
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as { message?: string } | null;
        throw new Error(body?.message || `Refresh failed (HTTP ${res.status})`);
      }
      const json = (await res.json()) as { ok: boolean; dashboard?: AdminDashboardData };
      if (!json.ok || !json.dashboard) throw new Error("Invalid dashboard response.");
      setData(json.dashboard);
    } catch (e) {
      setRefreshError(e instanceof Error ? e.message : "Could not refresh dashboard data.");
    } finally {
      setRefreshing(false);
    }
  };

  const { products, orders, customers, recentOrders, recentActivity, services } = data;
  const orderSplit =
    orders.available && orders.byStatus
      ? `${orders.byStatus.PENDING_PAYMENT} online · ${orders.byStatus.WHATSAPP_ENQUIRY} WhatsApp`
      : "Online & WhatsApp enquiries";

  return (
    <div className="mx-auto max-w-6xl space-y-9">
      {/* =====================================================================
          HERO BANNER
          ===================================================================== */}
      <section
        aria-labelledby="hero-welcome-heading"
        className="relative overflow-hidden rounded-[26px] border border-[#c6a76a]/35 bg-gradient-to-br from-[#1c1b18] via-[#171614] to-[#100f0d] p-6 shadow-[0_24px_50px_-20px_rgba(23,20,15,0.45)] sm:p-8 lg:p-10"
      >
        {heroImageSrc ? (
          <div className="pointer-events-none absolute inset-0 overflow-hidden opacity-20 mix-blend-overlay">
            <Image
              src={heroImageSrc}
              alt=""
              fill
              sizes="(min-width: 1200px) 1100px, 100vw"
              className="object-cover"
              priority
            />
          </div>
        ) : null}

        <div aria-hidden="true" className="pointer-events-none absolute -top-24 -right-24 size-96 rounded-full bg-[#c6a76a]/15 blur-3xl" />
        <div aria-hidden="true" className="pointer-events-none absolute -bottom-24 -left-24 size-80 rounded-full bg-[#c6a76a]/10 blur-3xl" />

        <div className="relative grid grid-cols-1 items-center gap-8 lg:grid-cols-[1.5fr_1fr]">
          <div className="min-w-0">
            <div className="inline-flex items-center gap-2 rounded-full border border-[#c6a76a]/40 bg-[#c6a76a]/10 px-3.5 py-1 text-[11px] font-semibold tracking-[0.24em] text-[#e9d6ab] uppercase">
              <Sparkles aria-hidden="true" className="size-3 text-[#c6a76a]" />
              <span>Luftansa Fragrance Craft Hub</span>
            </div>

            <h1
              id="hero-welcome-heading"
              className="mt-4 font-serif text-[32px] leading-[1.1] font-semibold tracking-[0.01em] text-white sm:text-[40px] lg:text-[44px]"
            >
              Welcome back, Administrator
            </h1>

            <p className="mt-3 max-w-xl text-[14.5px] leading-relaxed text-[#f8f5ec]/80 sm:text-[15.5px]">
              Monitor catalogue performance, fulfil online and WhatsApp orders, and track store activity in real time.
            </p>

            <div className="mt-5 flex flex-wrap items-center gap-3">
              <div className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-black/40 px-3.5 py-1.5 backdrop-blur-md">
                <ShieldCheck aria-hidden="true" className="size-4 text-[#c6a76a]" strokeWidth={1.8} />
                <span className="text-[13px] text-[#f8f5ec]/80">
                  Signed in as <strong className="font-semibold text-white" data-admin-email>{email}</strong>
                </span>
              </div>
              <button
                type="button"
                onClick={handleRefresh}
                disabled={refreshing}
                className="inline-flex items-center gap-1.5 rounded-full border border-[#c6a76a]/40 bg-black/35 px-3.5 py-1.5 text-[12.5px] font-medium text-[#e9d6ab] backdrop-blur-md transition-colors hover:border-[#c6a76a] hover:bg-white/10 disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#c6a76a]"
              >
                <RefreshCw aria-hidden="true" className={`size-3.5 ${refreshing ? "animate-spin" : ""}`} />
                <span>{refreshing ? "Refreshing…" : "Refresh metrics"}</span>
              </button>
            </div>

            <div className="mt-7 flex flex-wrap items-center gap-3">
              <Link
                href="/admin/products"
                className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-[#c6a76a] via-[#d6bc83] to-[#c6a76a] px-5 py-3 text-[14px] font-semibold text-[#171717] shadow-[0_4px_16px_rgba(198,167,106,0.35)] transition-all hover:brightness-105 hover:shadow-[0_6px_22px_rgba(198,167,106,0.45)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#c6a76a]"
              >
                <Package aria-hidden="true" className="size-4" strokeWidth={1.8} />
                <span>Manage Products</span>
                <ArrowRight aria-hidden="true" className="size-3.5" />
              </Link>
              <Link
                href="/admin/orders"
                className="inline-flex items-center gap-2 rounded-xl border border-[#c6a76a]/40 bg-white/5 px-4 py-3 text-[14px] font-medium text-[#f8f5ec] backdrop-blur-sm transition-colors hover:border-[#c6a76a]/70 hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#c6a76a]"
              >
                <ShoppingCart aria-hidden="true" className="size-4 text-[#c6a76a]" strokeWidth={1.8} />
                <span>Manage Orders</span>
              </Link>
              <Link
                href="/admin/media"
                className="inline-flex items-center gap-2 rounded-xl border border-white/20 bg-white/5 px-4 py-3 text-[14px] font-medium text-[#f8f5ec] backdrop-blur-sm transition-colors hover:border-[#c6a76a]/60 hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#c6a76a]"
              >
                <ImageIcon aria-hidden="true" className="size-4 text-[#c6a76a]" strokeWidth={1.8} />
                <span>Media Library</span>
              </Link>
            </div>
          </div>

          <div className="relative hidden lg:block">
            <div className="rounded-2xl border border-[#c6a76a]/30 bg-black/45 p-6 backdrop-blur-md">
              <div className="flex items-center justify-between border-b border-white/10 pb-4">
                <div>
                  <p className="text-[11px] font-semibold tracking-[0.2em] text-[#c6a76a] uppercase">Live Snapshot</p>
                  <p className="mt-0.5 font-serif text-[18px] font-semibold text-white">Store Health</p>
                </div>
                <span
                  className={`inline-flex size-2.5 rounded-full ${
                    data.databaseReachable
                      ? "bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.8)]"
                      : "bg-amber-400 shadow-[0_0_8px_rgba(251,191,36,0.8)]"
                  }`}
                  aria-hidden="true"
                />
              </div>
              <ul className="mt-4 space-y-3 text-[13px] text-[#f8f5ec]/80">
                <li className="flex items-center justify-between gap-2">
                  <span>Active Products</span>
                  <span className="font-semibold text-white lining-nums tabular-nums">
                    {products.available && products.activeProducts !== null && products.totalProducts !== null
                      ? `${products.activeProducts} / ${products.totalProducts}`
                      : "Unavailable"}
                  </span>
                </li>
                <li className="flex items-center justify-between gap-2">
                  <span>Total Orders</span>
                  <span className="font-semibold text-[#e9d6ab] lining-nums tabular-nums">
                    {orders.available && orders.totalOrders !== null ? orders.totalOrders.toLocaleString("en-IN") : "Unavailable"}
                  </span>
                </li>
                <li className="flex items-center justify-between gap-2">
                  <span>Unique Customers</span>
                  <span className="font-semibold text-white lining-nums tabular-nums">
                    {customers.available && customers.totalCustomers !== null
                      ? customers.totalCustomers.toLocaleString("en-IN")
                      : "Unavailable"}
                  </span>
                </li>
              </ul>
              <div className="mt-5 flex items-center justify-between border-t border-white/10 pt-4 text-[12.5px]">
                <span className="text-[#f8f5ec]/55" suppressHydrationWarning>Updated {formatIstTime(data.generatedAt)}</span>
                <Link
                  href="/"
                  target="_blank"
                  className="inline-flex items-center gap-1.5 font-medium text-[#c6a76a] transition-colors hover:text-[#e9d6ab]"
                >
                  <span>Preview Storefront</span>
                  <ArrowRight aria-hidden="true" className="size-3.5" />
                </Link>
              </div>
            </div>
          </div>
        </div>
      </section>

      {refreshError ? (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#e2b8ab] bg-[#fbeee9] px-5 py-3.5 text-[13.5px] text-[#7d2f21]"
        >
          <span className="flex items-center gap-2 font-medium">
            <AlertTriangle aria-hidden="true" className="size-4 shrink-0" />
            {refreshError}
          </span>
          <button
            type="button"
            onClick={handleRefresh}
            className="rounded-lg border border-[#c98e7e] bg-white px-3 py-1.5 text-[12.5px] font-semibold text-[#7d2f21] hover:bg-[#fdf6f4]"
          >
            Retry
          </button>
        </div>
      ) : null}

      {/* =====================================================================
          STORE OVERVIEW — PRODUCT & ORDER METRICS
          ===================================================================== */}
      <section aria-labelledby="overview-heading" className="space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 id="overview-heading" className="text-[12px] font-semibold tracking-[0.18em] text-[#7a5a2b] uppercase">
              Store overview
            </h2>
            <p className="mt-1 font-serif text-[24px] font-semibold text-brand-black sm:text-[26px]">
              Catalogue, Orders &amp; Customers
            </p>
          </div>
          <span className="text-[12.5px] text-brand-text/60" suppressHydrationWarning>
            Live DynamoDB figures · Refreshed {formatIstTime(data.generatedAt)} IST
          </span>
        </div>

        {/* Row 1: Products & Inventory (4 cards) */}
        <div>
          <h3 className="mb-3 text-[11.5px] font-semibold tracking-[0.15em] text-brand-text/60 uppercase">
            Catalogue &amp; Stock
          </h3>
          <ul className="grid grid-cols-1 gap-3.5 min-[480px]:grid-cols-2 lg:grid-cols-4">
            <MetricCard
              label="Total products"
              value={products.totalProducts}
              available={products.available}
              loading={refreshing}
              subtitle={
                products.available
                  ? `${products.activeProducts} active · ${products.inactiveProducts} inactive`
                  : products.error || "Database unavailable"
              }
              href="/admin/products"
              cta="All products"
              Icon={Package}
            />
            <MetricCard
              label="Active products"
              value={products.activeProducts}
              available={products.available}
              loading={refreshing}
              subtitle={products.available ? "Published on the live storefront" : "Product count unavailable"}
              href="/admin/products"
              cta="Review active"
              Icon={Sparkles}
            />
            <MetricCard
              label="Inactive products"
              value={products.inactiveProducts}
              available={products.available}
              loading={refreshing}
              subtitle={products.available ? "Hidden from public storefront" : "Product count unavailable"}
              href="/admin/products"
              cta="Review drafts"
              Icon={EyeOff}
            />
            <MetricCard
              label="Low-stock products"
              value={products.lowStockProducts}
              available={products.available}
              loading={refreshing}
              subtitle={
                products.available
                  ? `≤ ${products.lowStockThreshold} units · ${products.trackedStockProducts} stock-tracked${
                      products.outOfStockProducts ? ` (${products.outOfStockProducts} out)` : ""
                    }`
                  : "Stock levels unavailable"
              }
              href="/admin/products"
              cta="Manage stock"
              Icon={Boxes}
              badge={
                products.available && (products.lowStockProducts ?? 0) > 0
                  ? `${products.lowStockProducts} Alert${products.lowStockProducts === 1 ? "" : "s"}`
                  : undefined
              }
            />
          </ul>

          {products.available && products.lowStockItems.length > 0 ? (
            <div className="mt-3 flex flex-wrap items-center gap-2 rounded-xl border border-amber-200 bg-amber-50/70 px-4 py-2.5 text-[12.5px] text-amber-900">
              <AlertTriangle aria-hidden="true" className="size-4 shrink-0 text-amber-700" />
              <span className="font-semibold">Low-stock attention:</span>
              {products.lowStockItems.map((item) => (
                <Link
                  key={item.id}
                  href="/admin/products"
                  className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-white px-2.5 py-0.5 text-[12px] font-medium text-brand-black hover:border-brand-black"
                >
                  {item.name}
                  <span className="text-amber-800 tabular-nums">({item.minStock} left)</span>
                </Link>
              ))}
            </div>
          ) : null}
        </div>

        {/* Row 2: Orders & Customers (6 cards) */}
        <div>
          <h3 className="mb-3 text-[11.5px] font-semibold tracking-[0.15em] text-brand-text/60 uppercase">
            Orders &amp; Customers
          </h3>
          <ul className="grid grid-cols-1 gap-3.5 min-[480px]:grid-cols-2 lg:grid-cols-4">
            <MetricCard
              label="Total orders"
              value={orders.totalOrders}
              available={orders.available}
              loading={refreshing}
              subtitle={
                orders.available
                  ? orders.countsSource === "partial_gsi1"
                    ? "Latest 1,000 indexed for status split"
                    : "All online & WhatsApp orders"
                  : orders.error || "Order count unavailable"
              }
              href="/admin/orders"
              cta="All orders"
              Icon={ShoppingCart}
            />
            <MetricCard
              label="Pending orders"
              value={orders.pendingOrders}
              available={orders.available}
              loading={refreshing}
              subtitle={orders.available ? orderSplit : "Order breakdown unavailable"}
              href="/admin/orders/view/pending"
              cta="Open pending"
              Icon={Clock}
            />
            <MetricCard
              label="Confirmed orders"
              value={orders.confirmedOrders}
              available={orders.available}
              loading={refreshing}
              subtitle={orders.available ? "Paid or confirmed, awaiting fulfilment" : "Order breakdown unavailable"}
              href="/admin/orders/view/confirmed"
              cta="Open confirmed"
              Icon={CheckCircle2}
              badge={orders.available && (orders.confirmedOrders ?? 0) > 0 ? "To fulfil" : undefined}
            />
            <MetricCard
              label="Processing orders"
              value={orders.processingOrders}
              available={orders.available}
              loading={refreshing}
              subtitle={orders.available ? "Being prepared for dispatch" : "Order breakdown unavailable"}
              href="/admin/orders/view/processing"
              cta="Open processing"
              Icon={Cog}
            />
            <MetricCard
              label="Delivered orders"
              value={orders.deliveredOrders}
              available={orders.available}
              loading={refreshing}
              subtitle={orders.available ? "Completed: delivered to the customer" : "Order breakdown unavailable"}
              href="/admin/orders/view/delivered"
              cta="Open delivered"
              Icon={PackageCheck}
            />
            <MetricCard
              label="Cancelled orders"
              value={orders.cancelledOrders}
              available={orders.available}
              loading={refreshing}
              subtitle={orders.available ? "Cancelled orders across channels" : "Order breakdown unavailable"}
              href="/admin/orders/view/cancelled"
              cta="Open cancelled"
              Icon={CircleX}
            />
            <MetricCard
              label="Failed payments"
              value={orders.failedPaymentOrders}
              available={orders.available}
              loading={refreshing}
              subtitle={orders.available ? "Online checkouts whose payment failed" : "Order breakdown unavailable"}
              href="/admin/orders/view/failed-payments"
              cta="Open failed"
              Icon={CreditCard}
            />
            <MetricCard
              label="Total customers"
              value={customers.totalCustomers}
              available={customers.available}
              loading={refreshing}
              subtitle={customerSubtitle(customers)}
              href="/admin/customers"
              cta="View customers"
              Icon={Users}
            />
          </ul>

          {/* Every lifecycle status is shown somewhere: cards above, in-transit stages here. */}
          {orders.available && orders.byStatus ? (
            <div className="mt-3.5 flex flex-wrap items-center gap-2 rounded-2xl border border-[#e3d6bd] bg-[#fffdf8] px-4 py-3 text-[12.5px]">
              <span className="mr-1 font-semibold tracking-[0.08em] text-brand-text/60 uppercase">
                In transit:
              </span>
              {SECONDARY_ORDER_STATUSES.map((s) => {
                const count = orders.byStatus![s.status];
                return (
                  <Link
                    key={s.status}
                    href={`/admin/orders/view/${s.view}`}
                    className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 font-medium transition-colors hover:border-brand-black ${
                      count > 0 ? "border-[#d4bc8c] bg-brand-cream text-brand-black" : "border-[#ece2cf] bg-white text-brand-text/65"
                    }`}
                  >
                    <span>{s.label}</span>
                    <span className="font-semibold tabular-nums">{count}</span>
                  </Link>
                );
              })}
              {orders.legacyUnindexedOrders > 0 ? (
                <span className="ml-auto text-[11.5px] text-brand-text/55">
                  Includes {orders.legacyUnindexedOrders} earlier order{orders.legacyUnindexedOrders === 1 ? "" : "s"} counted from the order list
                </span>
              ) : null}
            </div>
          ) : null}
        </div>
      </section>

      {/* =====================================================================
          RECENT ORDERS & RECENT ACTIVITY (AUDIT TRAIL)
          ===================================================================== */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <section
          aria-labelledby="recent-orders-heading"
          className="flex flex-col justify-between rounded-2xl border border-[#e3d6bd] bg-[#fffdf8] p-6 shadow-[0_2px_8px_-2px_rgba(40,30,15,0.04)] sm:p-7"
        >
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#f0e6d2] pb-4">
              <div className="flex items-center gap-2.5">
                <span className="inline-flex size-9 items-center justify-center rounded-xl bg-brand-cream text-[#7a5a2b] ring-1 ring-brand-gold/30">
                  <ShoppingCart aria-hidden="true" className="size-4.5" strokeWidth={1.75} />
                </span>
                <h2 id="recent-orders-heading" className="font-serif text-[22px] font-semibold text-brand-black">
                  Recent orders
                </h2>
              </div>
              <Link
                href="/admin/orders"
                className="inline-flex items-center gap-1 text-[12.5px] font-semibold text-[#7a5a2b] hover:text-brand-black"
              >
                <span>View all orders</span>
                <ArrowRight aria-hidden="true" className="size-3.5" />
              </Link>
            </div>

            {refreshing ? (
              <ListSkeleton rows={4} />
            ) : !recentOrders.available ? (
              <div className="py-8 text-center">
                <p className="text-[14px] font-medium text-[#7d2f21]">{recentOrders.error || "Recent orders unavailable."}</p>
                <button
                  type="button"
                  onClick={handleRefresh}
                  className="mt-3 inline-flex items-center gap-1.5 rounded-xl border border-[#d9c79f] bg-white px-3.5 py-2 text-[13px] font-medium text-brand-black hover:border-brand-black"
                >
                  <RefreshCw aria-hidden="true" className="size-3.5" />
                  Retry
                </button>
              </div>
            ) : recentOrders.items.length === 0 ? (
              <div className="py-8 text-center sm:py-10">
                <div className="mx-auto inline-flex size-12 items-center justify-center rounded-full border border-brand-gold/30 bg-brand-cream/60 text-brand-text/45">
                  <ShoppingCart aria-hidden="true" className="size-5" strokeWidth={1.5} />
                </div>
                <p className="mt-3.5 text-[14.5px] font-medium text-brand-black">No orders placed yet</p>
                <p className="mx-auto mt-1 max-w-sm text-[13.5px] leading-relaxed text-brand-text/65">
                  Online Razorpay orders and WhatsApp checkout orders appear here automatically as customers place them.
                </p>
              </div>
            ) : (
              <ul className="mt-2 divide-y divide-[#efe6d4]">
                {recentOrders.items.map((o) => (
                  <RecentOrderRow key={o.id} order={o} />
                ))}
              </ul>
            )}
          </div>

          <div className="mt-4 flex items-center justify-between border-t border-[#f0e6d2] pt-4 text-[12.5px] text-brand-text/65">
            <span>Sorted newest first across Online &amp; WhatsApp channels</span>
            <Link href="/admin/orders" className="font-semibold text-brand-black underline decoration-brand-gold underline-offset-4">
              Orders workspace
            </Link>
          </div>
        </section>

        <section
          aria-labelledby="recent-activity-heading"
          className="flex flex-col justify-between rounded-2xl border border-[#e3d6bd] bg-[#fffdf8] p-6 shadow-[0_2px_8px_-2px_rgba(40,30,15,0.04)] sm:p-7"
        >
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#f0e6d2] pb-4">
              <div className="flex items-center gap-2.5">
                <span className="inline-flex size-9 items-center justify-center rounded-xl bg-brand-cream text-[#7a5a2b] ring-1 ring-brand-gold/30">
                  <History aria-hidden="true" className="size-4.5" strokeWidth={1.75} />
                </span>
                <h2 id="recent-activity-heading" className="font-serif text-[22px] font-semibold text-brand-black">
                  Recent activity
                </h2>
              </div>
              <span className="inline-flex items-center rounded-full border border-brand-gold/40 bg-brand-cream px-2.5 py-0.5 text-[11px] font-semibold tracking-[0.06em] text-[#7a5a2b] uppercase">
                Audit Trail
              </span>
            </div>

            {refreshing ? (
              <ListSkeleton rows={5} />
            ) : !recentActivity.available ? (
              <div className="py-8 text-center">
                <p className="text-[14px] font-medium text-[#7d2f21]">{recentActivity.error || "Audit trail unavailable."}</p>
                <button
                  type="button"
                  onClick={handleRefresh}
                  className="mt-3 inline-flex items-center gap-1.5 rounded-xl border border-[#d9c79f] bg-white px-3.5 py-2 text-[13px] font-medium text-brand-black hover:border-brand-black"
                >
                  <RefreshCw aria-hidden="true" className="size-3.5" />
                  Retry
                </button>
              </div>
            ) : recentActivity.items.length === 0 ? (
              <div className="py-8 text-center sm:py-10">
                <div className="mx-auto inline-flex size-12 items-center justify-center rounded-full border border-brand-gold/30 bg-brand-cream/60 text-brand-text/45">
                  <History aria-hidden="true" className="size-5" strokeWidth={1.5} />
                </div>
                <p className="mt-3.5 text-[14.5px] font-medium text-brand-black">No recent activity logged</p>
                <p className="mx-auto mt-1 max-w-sm text-[13.5px] leading-relaxed text-brand-text/65">
                  Admin updates to products, orders, media, and settings are recorded in monthly audit partitions and shown here.
                </p>
              </div>
            ) : (
              <ul className="mt-2 divide-y divide-[#efe6d4]">
                {recentActivity.items.map((item) => {
                  const href = activityHref(item);
                  return (
                    <li key={item.id} className="flex items-start gap-3 py-3 first:pt-1 last:pb-1">
                      <span className="mt-0.5 inline-flex size-8 shrink-0 items-center justify-center rounded-lg bg-brand-cream text-[#7a5a2b] ring-1 ring-brand-gold/30">
                        <ActivityIcon action={item.action} />
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-[12.5px] font-semibold text-brand-black">{formatActionLabel(item.action)}</span>
                          <span className="text-[11.5px] text-brand-text/55" suppressHydrationWarning>{formatIstDateTime(item.createdAt)}</span>
                        </div>
                        <p className="mt-0.5 break-words text-[13px] text-brand-text/80">{item.summary}</p>
                        <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11.5px] text-brand-text/55">
                          <span>By {item.actorEmail}</span>
                          {href && item.targetId ? (
                            <Link href={href} className="font-medium text-[#7a5a2b] hover:text-brand-black hover:underline">
                              Inspect {item.targetId}
                            </Link>
                          ) : null}
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          <div className="mt-4 border-t border-[#f0e6d2] pt-4 text-[12.5px] text-brand-text/60">
            Immutable audit logs · Current &amp; previous monthly partitions
          </div>
        </section>
      </div>

      {/* =====================================================================
          SYSTEM STATUS SECTION
          ===================================================================== */}
      <section
        aria-labelledby="system-heading"
        className="rounded-2xl border border-[#e3d6bd] bg-[#fffdf8] p-6 shadow-[0_2px_8px_-2px_rgba(40,30,15,0.04)] sm:p-7"
        data-admin-system
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#f0e6d2] pb-4">
          <div>
            <h2 id="system-heading" className="font-serif text-[22px] font-semibold text-brand-black">
              System status
            </h2>
            <p className="mt-0.5 text-[13px] text-brand-text/65">Live infrastructure and service verification</p>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-brand-gold/40 bg-brand-cream px-3 py-1 text-[11.5px] font-semibold tracking-wide text-[#7a5a2b] uppercase">
            <Lock aria-hidden="true" className="size-3 text-[#c6a76a]" strokeWidth={2} />
            Verified Admin Environment
          </span>
        </div>

        <ul className="mt-2 divide-y divide-[#efe6d4]">
          {services.map((svc) => {
            const style = SERVICE_STYLE[svc.state];
            const BadgeIcon = style.BadgeIcon;
            return (
              <li key={svc.id} className="flex items-start gap-3.5 py-4 first:pt-2 last:pb-2">
                <div className={`mt-0.5 inline-flex size-9 shrink-0 items-center justify-center rounded-xl ${style.iconBg}`}>
                  <ServiceIcon id={svc.id} />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-[14px] font-semibold text-brand-black">{svc.label}</p>
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold tracking-wide uppercase ${style.badge}`}
                    >
                      <BadgeIcon aria-hidden="true" className="size-3" strokeWidth={2.5} />
                      {svc.stateLabel}
                    </span>
                  </div>
                  <p className="mt-1 break-words text-[13px] text-brand-text/70">{svc.detail}</p>
                </div>
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}

/** Shown while the dashboard's live figures load (server streaming fallback). */
export function AdminDashboardSkeleton() {
  const card = (key: number) => (
    <li key={key} className="rounded-2xl border border-[#e3d6bd] bg-[#fffdf8] p-5">
      <div className="size-9 animate-pulse rounded-xl bg-[#ede2cc]" />
      <div className="mt-4 h-3.5 w-28 animate-pulse rounded bg-[#f4ebd8]" />
      <div className="mt-5 h-8 w-16 animate-pulse rounded-lg bg-[#ede2cc]" />
      <div className="mt-3 h-3 w-3/4 animate-pulse rounded bg-[#f4ebd8]" />
    </li>
  );
  return (
    <div className="mx-auto max-w-6xl space-y-9" aria-busy="true" aria-label="Loading dashboard" data-admin-dashboard-loading>
      <div className="h-[260px] animate-pulse rounded-[26px] bg-[#1c1b18]/90" />
      <ul className="grid grid-cols-1 gap-3.5 min-[480px]:grid-cols-2 lg:grid-cols-4">{[0, 1, 2, 3].map(card)}</ul>
      <ul className="grid grid-cols-1 gap-3.5 min-[480px]:grid-cols-2 lg:grid-cols-4">{[4, 5, 6, 7, 8, 9, 10, 11].map(card)}</ul>
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {[0, 1].map((i) => (
          <div key={i} className="rounded-2xl border border-[#e3d6bd] bg-[#fffdf8] p-6">
            <div className="h-6 w-40 animate-pulse rounded bg-[#ede2cc]" />
            <ListSkeleton rows={4} />
          </div>
        ))}
      </div>
    </div>
  );
}
