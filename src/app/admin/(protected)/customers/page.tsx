import type { Metadata } from "next";
import Link from "next/link";
import { Search } from "lucide-react";
import { BTN_PRIMARY_CLASS, BTN_SECONDARY_CLASS, dateTime, INPUT_CLASS, LABEL, LINK, Notice } from "@/components/admin/orders/order-ui";
import { requireAdminPage } from "@/lib/auth/require-admin";
import { getAdminOrderServices } from "@/lib/orders/admin-api";
import { searchCustomers } from "@/lib/orders/admin-queries";
import type { CustomerProfileItem } from "@/lib/orders/schemas";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Customers" };

/**
 * Admin → Customers: one record per mobile number, built from orders (there
 * is no customer login). Most recent order first; search by mobile or name.
 */
export default async function AdminCustomersPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireAdminPage();
  const raw = await searchParams;
  const q = typeof raw.q === "string" ? raw.q.slice(0, 80) : "";
  const services = getAdminOrderServices();
  let result: { items: CustomerProfileItem[]; cursor?: string; limitReached: boolean } | null = null;
  let error: string | null = null;
  if (services) {
    try {
      result = await searchCustomers(services.orders, raw);
    } catch (e) {
      console.error("[admin] customer list failed:", e instanceof Error ? e.name : "unknown error");
      error = "Customers could not be loaded. Please try again.";
    }
  }
  const hasCursor = typeof raw.cursor === "string" && raw.cursor.length > 0;

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <div>
        <p className="text-[11.5px] font-semibold tracking-[0.18em] text-[#7a5a2b] uppercase">Orders</p>
        <h1 className="mt-1 font-serif text-[28px] leading-tight font-semibold text-brand-black sm:text-[32px]">Customers</h1>
        <p className="mt-1.5 max-w-3xl text-[14px] leading-relaxed text-brand-text/70">
          Everyone who has placed an order, online or on WhatsApp, grouped by mobile number. Customers who placed orders before the order-management update appear after the one-time backfill.
        </p>
      </div>
      <form method="get" action="/admin/customers" role="search" aria-label="Search customers" className="flex flex-wrap items-end gap-3 rounded-2xl border border-[#e3d6bd] bg-white p-4">
        <label className="block min-w-[16rem] flex-1">
          <span className={LABEL}>Search</span>
          <span className="relative mt-1 block">
            <Search aria-hidden="true" className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-brand-text/40" />
            <input name="q" defaultValue={q} maxLength={80} placeholder="Mobile number, name or email" className={`${INPUT_CLASS} pl-9`} />
          </span>
        </label>
        <Link href="/admin/customers" className={BTN_SECONDARY_CLASS}>
          Clear
        </Link>
        <button type="submit" className={BTN_PRIMARY_CLASS}>
          Search
        </button>
      </form>

      {!services ? (
        <Notice>The store database is not configured.</Notice>
      ) : error ? (
        <Notice tone="error">{error}</Notice>
      ) : result && result.items.length === 0 ? (
        <Notice>{q ? "No customers match this search." : hasCursor ? "No more customers." : "No customers yet."}</Notice>
      ) : result ? (
        <section aria-label="Customers">
          {result.limitReached ? <p className="mb-3 text-[13px] text-brand-text/65">Searched the most recent customers; use “Continue search” for older ones.</p> : null}
          <ul className="grid gap-3 sm:grid-cols-2">
            {result.items.map((c) => (
              <li key={c.id} className="rounded-2xl border border-[#e3d6bd] bg-[#fffdf8] p-4">
                <Link href={`/admin/customers/${c.id}`} className={`text-[15px] ${LINK}`}>
                  {c.name}
                </Link>
                <p className="mt-1 text-[13.5px] text-brand-text/75">
                  +91 {c.phone}
                  {c.email ? ` · ${c.email}` : ""}
                </p>
                <p className="mt-1 text-[12.5px] text-brand-text/60">
                  {c.orderCount} order{c.orderCount === 1 ? "" : "s"} · last {dateTime(c.lastOrderAt)}
                </p>
              </li>
            ))}
          </ul>
          <nav aria-label="Customer pages" className="mt-5 flex justify-between text-[14px]">
            {hasCursor ? (
              <Link href={q ? `/admin/customers?q=${encodeURIComponent(q)}` : "/admin/customers"} className={LINK}>
                ← First page
              </Link>
            ) : (
              <span />
            )}
            {result.cursor ? (
              <Link href={`/admin/customers?${new URLSearchParams({ ...(q ? { q } : {}), cursor: result.cursor }).toString()}`} className={LINK}>
                {result.limitReached ? "Continue search →" : "Next page →"}
              </Link>
            ) : null}
          </nav>
        </section>
      ) : null}
    </div>
  );
}
