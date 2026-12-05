import { z } from "zod";
import { withAdmin } from "@/lib/auth/require-admin";
import { orderIdParam, readAdminBody, rupeesToPaiseSchema, runOrderAction } from "@/lib/orders/admin-api";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const bodySchema = z.object({ reason: z.string().max(300), amountInr: rupeesToPaiseSchema });

/**
 * POST /api/admin/orders/[orderId]/refund-requests: records a refund request
 * for a paid online order. No money moves here: the refund is issued in the
 * Razorpay Dashboard and its signed webhook updates the order.
 */
export const POST = withAdmin<{ orderId: string }>(async (request, { params, session }) =>
  runOrderAction("refund request", async ({ returns }) => {
    const orderId = orderIdParam((await params).orderId);
    const body = await readAdminBody(request, bodySchema);
    const created = await returns.recordRefundRequest(orderId, { reason: body.reason, amountPaise: body.amountInr }, { email: session.email });
    return { request: { id: created.id, status: created.status } };
  }),
);
