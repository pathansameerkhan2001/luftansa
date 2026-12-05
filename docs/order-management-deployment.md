# Order management: deployment and recovery runbook

Covers Phase A (order lifecycle data model) and Phase B (admin order
management). Read this before the first deployment of these changes.

## 1. What changes in the database

Nothing is deleted or renamed. Orders stay in the single `luftansa-store`
table. The new code uses an **expand/contract** format so the currently
deployed release (commit `809b5d7`, "first release" below) can keep reading
every order the new code writes:

| Attribute | Holds | Read by |
|---|---|---|
| `orderStatus` | First-release value (`PENDING`, `PAID`, `PROCESSING`, `SHIPPED`, `DELIVERED`, `CANCELLED`, `PAYMENT_FAILED`) | first release and new code |
| `paymentStatus` | First-release value (`CREATED`, `CAPTURED`, `FAILED`, `NOT_APPLICABLE`) | first release and new code |
| `lifecycleStatus` | New status (adds `CONFIRMED`, `PACKED`, `OUT_FOR_DELIVERY`, `WHATSAPP_ENQUIRY`, …) | new code only |
| `lifecyclePayment` | New payment status (`PENDING`, `PAID`, `FAILED`, `REFUNDED`, `PARTIALLY_REFUNDED`) | new code only |
| New items | `ORDER#…/EVENT#…` history, `CUSTOMER#…` profiles and pointers, `RETURN#…` requests, return settings, audit entries | new code only (first release ignores them) |

New code reads `lifecycleStatus` / `lifecyclePayment` when present and
otherwise translates the legacy values, so orders written by either release
are understood. The mapping is tested in `test/order-lifecycle.test.ts`,
section 10 ("Rollback safety"), against a copy of the first release's schema
(`test/fixtures/first-release-order-schema.ts`):

* every paid order still reads as paid to the first release (no second
  charge, no second capture);
* WhatsApp orders never read as paid (`NOT_APPLICABLE`);
* cancelled and failed orders stay closed.

## 2. Deployment order

1. Merge and deploy normally (Preview first, then Production). No downtime;
   no migration needs to run first.
2. In the Razorpay Dashboard (Live Mode webhook for `/api/webhooks/razorpay`)
   additionally enable **refund.created, refund.processed, refund.failed**
   (and keep `payment.refunded`). Without them refunds issued in the Razorpay
   Dashboard are not reflected on orders. Existing payment events stay as they are.
3. Check `/admin/orders`: new orders appear immediately. Older orders appear in
   the status lists only after the backfill (the page shows a notice while
   counts differ).
4. Backfill (only with approval):
   `npm run orders:backfill` (dry run, read-only, prints counts) →
   review → `npm run orders:backfill -- --apply --confirm-production-write --actor <admin-email>`
   (the actor must be an allow-listed admin). It is idempotent and can be
   repeated at any time.
5. Review Admin → Returns & Refunds → Return settings. Customer return
   requests are allowed by default with **no return period** (none is assumed
   until the business policy is final); every request still needs an admin
   decision. Turn requests off there, or set the period, as the policy decides.
   (Customers can submit requests once the Phase C tracking page ships.)

## 3. If something goes wrong

Prefer the smallest action that stops the problem.

### a. Admin order actions misbehave → kill switch (no redeploy of code)
Set `ORDER_ADMIN_ACTIONS=off` in Vercel (Production) and redeploy the same
commit. All admin order changes return 503; viewing, checkout, Razorpay
webhooks and WhatsApp ordering keep working. Remove the variable to re-enable.

### b. Storefront or checkout problem → Vercel Instant Rollback
Promote the previous Production deployment (`809b5d7`). This is safe because
the legacy `orderStatus` / `paymentStatus` attributes are kept up to date on
every write. When the first release rewrites an order it writes the whole item
through its own schema, which drops `lifecycleStatus` / `lifecyclePayment`, so
the new code then falls back to the (current) legacy values: a stale lifecycle
value cannot survive a first-release write. After rollback:

* the first release shows the legacy status (e.g. `PACKED` and `CONFIRMED`
  online orders show as `PAID`; `OUT_FOR_DELIVERY` shows as `SHIPPED`);
* history, customers, returns and audit items stay in the table, unused;
* stock already deducted stays deducted (it is correct stock).

When the fix is redeployed, re-run the backfill dry run; apply it if it
reports changes (orders touched by the first release during the rollback get
their lifecycle attributes back from their legacy values).

### c. Data problem in specific orders
Every admin change is written in one transaction together with an order
history item and an audit entry (actor, time, before/after). Use the order's
History panel in Admin, then correct the order with a normal admin action.
Do not edit items by hand in the DynamoDB console unless unavoidable; if you
must, change `lifecycleStatus` and `orderStatus` together and increment
`version`.

Point-in-time recovery: enable DynamoDB PITR on `luftansa-store` before the
first deployment (AWS console → table → Backups) so a whole-table restore is
possible as a last resort. A restore creates a new table; it does not
overwrite the live one.

## 4. Known limitations during a rollback

* If the first release rewrites an order (e.g. a late webhook), new-only
  fields on that order such as courier details or the offline-payment record
  are dropped from the order item. The history items still contain them; the
  backfill restores status but not those fields.
* The first release could capture a payment for an order that the new code
  had already cancelled while unpaid (the first release's own behaviour).
  Such a payment would need a refund from the Razorpay Dashboard.
* Return requests made through the new code cannot be acted on until the new
  code is redeployed.

## 5. Things not done automatically

* No refunds are issued by the app: refunds are issued in the Razorpay
  Dashboard; webhooks update the order.
* No customer notifications are sent (Phase F builds the framework with
  sending disabled).
* The backfill never runs on deploy.
