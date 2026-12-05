import { z } from "zod";
import { withAdmin } from "@/lib/auth/require-admin";
import { expectedVersionSchema, noteSchema, orderIdParam, readAdminBody, runOrderAction } from "@/lib/orders/admin-api";
import { ORDER_STATUSES } from "@/lib/orders/schemas";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const bodySchema = z.object({
  to: z.enum(ORDER_STATUSES),
  note: noteSchema,
  /** Required to mark an order shipped (validated by the service). */
  shipment: z.record(z.string(), z.unknown()).optional(),
  expectedVersion: expectedVersionSchema,
});

/**
 * POST /api/admin/orders/[orderId]/status: admin status change. Allowed
 * changes, stock, courier details and payment rules are enforced by
 * OrdersService.changeStatus; payment status is never changed here.
 */
export const POST = withAdmin<{ orderId: string }>(async (request, { params, session }) =>
  runOrderAction("order status change", async ({ orders }) => {
    const orderId = orderIdParam((await params).orderId);
    const body = await readAdminBody(request, bodySchema);
    const order = await orders.changeStatus(orderId, body.to, { email: session.email }, { note: body.note, shipment: body.shipment as never, expectedVersion: body.expectedVersion });
    return { order: { id: order.id, version: order.version, orderStatus: order.orderStatus, paymentStatus: order.paymentStatus } };
  }),
);
