import type { Metadata } from "next";
import { OrdersList } from "@/components/admin/orders/OrdersList";
import { requireAdminPage } from "@/lib/auth/require-admin";
import { parseOrderSearchParams } from "@/lib/orders/admin-queries";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "All Orders" };

/** Admin → All Orders: online and WhatsApp orders with search, filters and pagination. */
export default async function AdminOrdersPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireAdminPage();
  return <OrdersList view="all" params={parseOrderSearchParams(await searchParams)} />;
}
