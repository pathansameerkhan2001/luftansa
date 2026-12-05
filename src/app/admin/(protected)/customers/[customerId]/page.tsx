import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { BackLink, ChannelBadge, dateTime, LINK, Notice, PANEL, PaymentPill, rupees, StatusPill } from "@/components/admin/orders/order-ui";
import { requireAdminPage } from "@/lib/auth/require-admin";
import { getAdminOrderServices } from "@/lib/orders/admin-api";
import { customerTotals } from "@/lib/orders/admin-queries";
import type { OrderItem } from "@/lib/orders/schemas";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Customer" };

const MAX_ORDERS = 100;

/** Admin → Customer: contact details and order history (amounts received are actual payments, never estimates). */
export default async function AdminCustomerPage({ params }: { params: Promise<{ customerId: string }> }) {
  await requireAdminPage();
  const { customerId } = await params;
  if (!/^IN[6-9]\d{9}$/.test(customerId)) notFound();
  const services = getAdminOrderServices();
  if (!services) {
    return (
      <div className="mx-auto max-w-5xl">
        <Notice>The store database is not configured.</Notice>
      </div>
    );
  }
  const [customer, pointers] = await Promise.all([services.orders.getCustomer(customerId), services.orders.listCustomerOrderIds(customerId, { limit: MAX_ORDERS })]);
  if (!customer && pointers.orderIds.length === 0) notFound();
  const orders = (await Promise.all(pointers.orderIds.map((id) => services.orders.get(id)))).filter((o): o is OrderItem => Boolean(o));
  const latest = orders[0];
  const name = customer?.name ?? latest?.customer.name ?? "Customer";
  const totals = customerTotals(orders);

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <BackLink href="/admin/customers">Customers</BackLink>
      <header>
        <p className="text-[11.5px] font-semibold tracking-[0.18em] text-[#7a5a2b] uppercase">Customer</p>
        <h1 className="mt-1 font-serif text-[28px] leading-tight font-semibold text-brand-black sm:text-[32px]">{name}</h1>
        <p className="mt-1.5 text-[14px] text-brand-text/75">
          <a href={`tel:+91${customerId.slice(2)}`} className={LINK}>
            +91 {customerId.slice(2)}
          </a>
          {customer?.email ?? latest?.customer.email ? (
            <>
              {" · "}
              <a href={`mailto:${customer?.email ?? latest?.customer.email}`} className={LINK}>
                {customer?.email ?? latest?.customer.email}
              </a>
            </>
          ) : null}
        </p>
      </header>

      <section aria-label="Summary" className="grid gap-3 sm:grid-cols-4">
        {[
          ["Orders", String(customer?.orderCount ?? orders.length)],
          ["Paid orders", String(totals.paidOrders)],
          ["Received online (net of refunds)", rupees(totals.onlinePaise)],
          ["Received offline (WhatsApp)", rupees(totals.offlinePaise)],
        ].map(([k, v]) => (
          <div key={k} className={PANEL}>
            <p className="text-[12.5px] text-brand-text/65">{k}</p>
            <p className="mt-1 font-serif text-[24px] font-semibold text-brand-black tabular-nums">{v}</p>
          </div>
        ))}
      </section>

      {latest ? (
        <section aria-labelledby="latest-address" className={PANEL}>
          <h2 id="latest-address" className="font-serif text-[20px] font-semibold">Latest delivery address</h2>
          <address className="mt-2 text-[13.5px] leading-relaxed not-italic">
            {latest.customer.addressLine1}
            {latest.customer.addressLine2 ? `, ${latest.customer.addressLine2}` : ""}
            <br />
            {latest.customer.city}, {latest.customer.state} – {latest.customer.pincode}
          </address>
        </section>
      ) : null}

      <section aria-labelledby="customer-orders" className={PANEL}>
        <h2 id="customer-orders" className="font-serif text-[20px] font-semibold">Order history</h2>
        {orders.length === 0 ? (
          <p className="mt-3 text-[13.5px] text-brand-text/65">No orders found.</p>
        ) : (
          <ul className="mt-3 divide-y divide-[#efe6d4]">
            {orders.map((o) => (
              <li key={o.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div className="min-w-0">
                  <Link href={`/admin/orders/${o.id}`} className={`font-mono text-[13.5px] font-semibold ${LINK}`}>
                    {o.id}
                  </Link>
                  <p className="mt-0.5 flex flex-wrap items-center gap-x-3 text-[12.5px] text-brand-text/65">
                    <span>{dateTime(o.createdAt)}</span>
                    <ChannelBadge channel={o.channel} />
                    <span className="tabular-nums">{rupees(o.totalPaise)}</span>
                  </p>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <StatusPill status={o.orderStatus} />
                  <PaymentPill status={o.paymentStatus} />
                </div>
              </li>
            ))}
          </ul>
        )}
        {pointers.cursor ? <p className="mt-3 text-[12.5px] text-brand-text/60">Showing the latest {MAX_ORDERS} orders.</p> : null}
      </section>
    </div>
  );
}
