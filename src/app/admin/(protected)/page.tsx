import type { Metadata } from "next";
import { Suspense } from "react";
import { AdminDashboardClient, AdminDashboardSkeleton } from "@/components/admin/AdminDashboardClient";
import { HERO_BANNER } from "@/components/hero/hero-banner";
import { getAdminDashboardData } from "@/lib/admin/dashboard";
import { requireAdminPage } from "@/lib/auth/require-admin";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Dashboard" };

/** Live figures (DynamoDB); streamed in behind the skeleton. */
async function DashboardData({ email }: { email: string }) {
  const initialData = await getAdminDashboardData();
  return <AdminDashboardClient email={email} heroImageSrc={HERO_BANNER.src || undefined} initialData={initialData} />;
}

export default async function AdminDashboardPage() {
  const session = await requireAdminPage();
  return (
    <Suspense fallback={<AdminDashboardSkeleton />}>
      <DashboardData email={session.email} />
    </Suspense>
  );
}
