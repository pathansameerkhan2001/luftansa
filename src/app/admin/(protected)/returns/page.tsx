import type { Metadata } from "next";
import Link from "next/link";
import { ReturnSettingsForm } from "@/components/admin/orders/OrderActions";
import { dateTime, LINK, Notice, PANEL, ReturnPill, rupees } from "@/components/admin/orders/order-ui";
import { requireAdminPage } from "@/lib/auth/require-admin";
import { getAdminOrderServices } from "@/lib/orders/admin-api";
import { RETURN_REQUEST_STATUSES, RETURN_REQUEST_STATUS_LABEL, type ReturnRequestItem, type ReturnRequestStatus, type ReturnSettings } from "@/lib/orders/schemas";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Returns & Refunds" };

/**
 * Admin → Returns & Refunds: customer return requests and admin-recorded
 * refund requests, newest first, plus the return settings. Decisions are made
 * on the order page (with the full order in view).
 */
export default async function AdminReturnsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireAdminPage();
  const raw = await searchParams;
  const status = typeof raw.status === "string" && (RETURN_REQUEST_STATUSES as readonly string[]).includes(raw.status) ? (raw.status as ReturnRequestStatus) : undefined;
  const cursor = typeof raw.cursor === "string" && /^[A-Za-z0-9_-]{1,2048}$/.test(raw.cursor) ? raw.cursor : undefined;
  const services = getAdminOrderServices();
  let list: { items: ReturnRequestItem[]; cursor?: string } | null = null;
  let settings: ReturnSettings | null = null;
  let version: number | null = null;
  let error: string | null = null;
  if (services) {
    try {
      // Status is filtered while reading (requests are few); up to 4 pages of 50 per view.
      const items: ReturnRequestItem[] = [];
      let next = cursor;
      let pages = 0;
      do {
        const page = await services.returns.list({ limit: 50, cursor: next });
        items.push(...page.items.filter((r) => !status || r.status === status));
        next = page.cursor;
      } while (next && ++pages < 4 && items.length < 25);
      list = { items, cursor: next };
      [settings, version] = await Promise.all([services.returns.getSettings(), services.returns.getSettingsVersion()]);
    } catch (e) {
      console.error("[admin] returns list failed:", e instanceof Error ? e.name : "unknown error");
      error = "Requests could not be loaded. Please try again.";
    }
  }

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <div>
        <p className="text-[11.5px] font-semibold tracking-[0.18em] text-[#7a5a2b] uppercase">Orders</p>
        <h1 className="mt-1 font-serif text-[28px] leading-tight font-semibold text-brand-black sm:text-[32px]">Returns &amp; Refunds</h1>
        <p className="mt-1.5 max-w-3xl text-[14px] leading-relaxed text-brand-text/70">
          Return requests from customers and refund requests recorded by the team. Every request needs a decision. Refunds are issued in the Razorpay Dashboard; the order’s payment status changes only when Razorpay confirms the refund.
        </p>
      </div>

      <nav aria-label="Requests by status" className="flex flex-wrap gap-2">
        {[undefined, ...RETURN_REQUEST_STATUSES].map((s) => (
          <Link
            key={s ?? "all"}
            href={s ? `/admin/returns?status=${s}` : "/admin/returns"}
            aria-current={status === s ? "page" : undefined}
            className={`rounded-full border px-3 py-1 text-[12.5px] font-medium ${status === s ? "border-brand-black bg-brand-black text-white" : "border-[#d9c79f] bg-white hover:border-brand-black"}`}
          >
            {s ? RETURN_REQUEST_STATUS_LABEL[s] : "All"}
          </Link>
        ))}
      </nav>

      {!services ? (
        <Notice>The store database is not configured.</Notice>
      ) : error ? (
        <Notice tone="error">{error}</Notice>
      ) : (
        <div className="grid gap-5 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
          <section aria-label="Requests">
            {list && list.items.length === 0 ? (
              <Notice>{status ? `No ${RETURN_REQUEST_STATUS_LABEL[status].toLowerCase()} requests.` : "No return or refund requests yet."}</Notice>
            ) : (
              <ul className="space-y-3">
                {list?.items.map((r) => (
                  <li key={r.id} className="rounded-2xl border border-[#e3d6bd] bg-[#fffdf8] p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-[13.5px] font-semibold">
                        {r.type === "RETURN" ? "Return" : "Refund request"} · <span className="font-mono">{r.id}</span>
                      </p>
                      <ReturnPill status={r.status} />
                    </div>
                    <p className="mt-1.5 text-[13.5px] break-words">{r.reason}</p>
                    <p className="mt-1.5 text-[12.5px] text-brand-text/60">
                      Order{" "}
                      <Link href={`/admin/orders/${r.orderId}#returns`} className={`font-mono ${LINK}`}>
                        {r.orderId}
                      </Link>{" "}
                      · {dateTime(r.createdAt)}
                      {r.refundAmountPaise !== undefined ? ` · refund ${rupees(r.refundAmountPaise)}` : ""}
                      {r.requestedVia === "tracking" ? " · from the customer" : ` · recorded by ${r.requestedBy}`}
                    </p>
                  </li>
                ))}
              </ul>
            )}
            {list?.cursor ? (
              <p className="mt-4 text-[14px]">
                <Link href={`/admin/returns?${new URLSearchParams({ ...(status ? { status } : {}), cursor: list.cursor }).toString()}`} className={LINK}>
                  Older requests →
                </Link>
              </p>
            ) : null}
          </section>
          <section aria-labelledby="return-settings" className={PANEL}>
            <h2 id="return-settings" className="font-serif text-[20px] font-semibold">Return settings</h2>
            <div className="mt-4">{settings ? <ReturnSettingsForm enabled={settings.customerRequestsEnabled} windowDays={settings.windowDays} version={version} /> : null}</div>
          </section>
        </div>
      )}
    </div>
  );
}
