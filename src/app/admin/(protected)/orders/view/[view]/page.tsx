import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { OrdersList } from "@/components/admin/orders/OrdersList";
import { requireAdminPage } from "@/lib/auth/require-admin";
import { isOrderView, ORDER_VIEWS, parseOrderSearchParams } from "@/lib/orders/admin-queries";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ view: string }> }): Promise<Metadata> {
  const { view } = await params;
  return { title: isOrderView(view) ? ORDER_VIEWS[view].label : "Orders" };
}

/** Admin → an order status section (Pending, Confirmed, …, Failed Payments). */
export default async function AdminOrderViewPage({
  params,
  searchParams,
}: {
  params: Promise<{ view: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireAdminPage();
  const { view } = await params;
  if (!isOrderView(view) || view === "all") notFound();
  return <OrdersList view={view} params={parseOrderSearchParams(await searchParams)} />;
}
