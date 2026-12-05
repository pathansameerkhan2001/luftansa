import { z } from "zod";
import { withAdmin } from "@/lib/auth/require-admin";
import { expectedVersionSchema, orderIdParam, readAdminBody, runOrderAction } from "@/lib/orders/admin-api";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const bodySchema = z.object({ shipment: z.record(z.string(), z.unknown()), expectedVersion: expectedVersionSchema });

/** PUT /api/admin/orders/[orderId]/shipment: add or correct courier details (Packed onwards). */
export const PUT = withAdmin<{ orderId: string }>(async (request, { params, session }) =>
  runOrderAction("order shipment update", async ({ orders }) => {
    const orderId = orderIdParam((await params).orderId);
    const body = await readAdminBody(request, bodySchema);
    const order = await orders.updateShipment(orderId, body.shipment as never, { email: session.email }, body.expectedVersion);
    return { order: { id: order.id, version: order.version } };
  }),
);
