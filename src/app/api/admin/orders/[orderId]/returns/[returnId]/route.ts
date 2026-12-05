import { z } from "zod";
import { withAdmin } from "@/lib/auth/require-admin";
import { orderIdParam, readAdminBody, returnIdParam, rupeesToPaiseSchema, runOrderAction } from "@/lib/orders/admin-api";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const bodySchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("approve"), note: z.string().max(500).optional(), refundAmountInr: rupeesToPaiseSchema.optional() }),
  z.object({ action: z.literal("reject"), note: z.string().max(500) }),
  z.object({ action: z.literal("complete"), note: z.string().max(300).optional() }),
]);

/** POST /api/admin/orders/[orderId]/returns/[returnId]: approve, reject (reason required) or complete a request. */
export const POST = withAdmin<{ orderId: string; returnId: string }>(async (request, { params, session }) =>
  runOrderAction("return decision", async ({ returns }) => {
    const p = await params;
    const orderId = orderIdParam(p.orderId);
    const returnId = returnIdParam(p.returnId);
    const body = await readAdminBody(request, bodySchema);
    const actor = { email: session.email };
    const saved =
      body.action === "complete"
        ? await returns.complete(orderId, returnId, actor, body.note)
        : await returns.decide(orderId, returnId, body.action === "approve" ? "APPROVED" : "REJECTED", actor, {
            note: body.note,
            ...(body.action === "approve" && body.refundAmountInr !== undefined ? { refundAmountPaise: body.refundAmountInr } : {}),
          });
    return { request: { id: saved.id, status: saved.status } };
  }),
);
