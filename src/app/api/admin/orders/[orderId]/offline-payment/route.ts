import { z } from "zod";
import { withAdmin } from "@/lib/auth/require-admin";
import { expectedVersionSchema, orderIdParam, readAdminBody, runOrderAction } from "@/lib/orders/admin-api";
import { OFFLINE_PAYMENT_METHODS } from "@/lib/orders/schemas";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const bodySchema = z.object({
  method: z.enum(OFFLINE_PAYMENT_METHODS),
  reference: z.string().max(80).optional(),
  receivedOn: z.string(),
  expectedVersion: expectedVersionSchema,
});

/**
 * POST /api/admin/orders/[orderId]/offline-payment: WhatsApp orders only.
 * Records a UPI/cash payment received outside Razorpay, for the full total.
 */
export const POST = withAdmin<{ orderId: string }>(async (request, { params, session }) =>
  runOrderAction("offline payment", async ({ orders }) => {
    const orderId = orderIdParam((await params).orderId);
    const { expectedVersion, ...payment } = await readAdminBody(request, bodySchema);
    const order = await orders.recordOfflinePayment(orderId, payment, { email: session.email }, expectedVersion);
    return { order: { id: order.id, version: order.version, paymentStatus: order.paymentStatus } };
  }),
);
