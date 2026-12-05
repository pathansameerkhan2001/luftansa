import { z } from "zod";
import { withAdmin } from "@/lib/auth/require-admin";
import { readAdminBody, runOrderAction } from "@/lib/orders/admin-api";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const bodySchema = z.object({
  customerRequestsEnabled: z.boolean(),
  windowDays: z.number().int().min(1).max(365).nullable(),
  /** Version of the settings the admin saw (null: never saved). */
  expectedVersion: z.number().int().min(1).nullable(),
});

/** PUT /api/admin/settings/returns: customer return requests on/off and the return period (unset = no automatic limit). */
export const PUT = withAdmin(async (request, { session }) =>
  runOrderAction("return settings", async ({ returns }) => {
    const { expectedVersion, ...settings } = await readAdminBody(request, bodySchema);
    return { settings: await returns.saveSettings(settings, { email: session.email }, expectedVersion) };
  }),
);
