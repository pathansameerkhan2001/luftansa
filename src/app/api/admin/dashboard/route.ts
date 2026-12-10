import { NextResponse } from "next/server";
import { withAdmin } from "@/lib/auth/require-admin";
import { getAdminDashboardData } from "@/lib/admin/dashboard";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET /api/admin/dashboard
 * Live Admin Dashboard snapshot (metrics, recent orders, recent audit activity,
 * and service connectivity). Protected by Cognito session verification.
 */
export const GET = withAdmin(async () => {
  try {
    const dashboard = await getAdminDashboardData();
    return NextResponse.json({ ok: true, dashboard });
  } catch (e) {
    console.error("[admin] dashboard snapshot failed:", e instanceof Error ? e.name : "unknown");
    return NextResponse.json(
      { error: "dashboard_load_failed", message: "Could not load dashboard metrics. Please try again." },
      { status: 500 },
    );
  }
});
