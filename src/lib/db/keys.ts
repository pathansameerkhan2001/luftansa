/**
 * Single-table key design for `luftansa-store` (pk/sk, both strings).
 *
 *   PRODUCT#<id>   META | VARIANT#<ml> | STOCK#<iso>#<uid>
 *   ORDER#<id>     META                    (+ GSI1: ORDERS / CREATED#<iso>#<id>,
 *                                            GSI2: ORDER_STATUS#<status> / CREATED#<iso>#<id>)
 *                  EVENT#<iso>#<uid>       order activity history (one item per change)
 *                  RETURN#<rid>            return / refund request (+ GSI1: RETURNS / REQUESTED#<iso>#<rid>)
 *   CHECKOUT#<sha256 of the client idempotency key>  META   (one order per checkout attempt)
 *   RZP_ORDER#<razorpay order id>  META   (Razorpay order -> our order)
 *   RZP_EVENT#<webhook event id>   META   (processed webhook events, idempotency)
 *   RATELIMIT#<scope>#<ip hash>    W#<window start>
 *   CUSTOMER#<id>  PROFILE (+ GSI1: CUSTOMERS / LAST_ORDER#<iso>#<id>) | ORDER#<iso>#<orderId>
 *                  (<id> is derived from the mobile number: IN<10 digits>)
 *   CONTENT#<module>  ENTRY#<id>        (CMS entries, Phase 3)
 *   CONTENT#<sec>  PUBLISHED | DRAFT | V#<n>  (reserved, unused)
 *   SETTINGS       STORE | SHIPPING | SOCIAL | CONTACT | RETURNS
 *   PROMO#<id>     META
 *   MEDIA#<id>     META   (+ GSI1: MEDIA / UPLOADED#<iso>#<id>)
 *   STATS          COUNTERS
 *   AUDIT#<yyyy-mm> <iso>#<uid>
 *
 * Identifiers are validated so user input can never inject "#" separators or
 * address another entity's partition.
 */

export const ENTITY = {
  product: "PRODUCT",
  productType: "PRODUCT_TYPE",
  variant: "VARIANT",
  stock: "STOCK",
  order: "ORDER",
  orderItem: "ORDER_ITEM",
  orderEvent: "ORDER_EVENT",
  customer: "CUSTOMER",
  customerOrder: "CUSTOMER_ORDER",
  returnRequest: "RETURN_REQUEST",
  returnSettings: "RETURN_SETTINGS",
  content: "CONTENT",
  settings: "SETTINGS",
  promo: "PROMO",
  media: "MEDIA",
  stats: "STATS",
  audit: "AUDIT",
  checkoutKey: "CHECKOUT_KEY",
  paymentRef: "PAYMENT_REF",
  webhookEvent: "WEBHOOK_EVENT",
  rateLimit: "RATE_LIMIT",
} as const;
export type EntityType = (typeof ENTITY)[keyof typeof ENTITY];

export interface ItemKey {
  pk: string;
  sk: string;
}

const ID = /^[A-Za-z0-9_-]{1,64}$/;

export class InvalidKeyError extends Error {}

/** Validates an identifier used inside a key. */
export function assertId(value: string, label = "id"): string {
  if (!ID.test(value)) throw new InvalidKeyError(`Invalid ${label}`);
  return value;
}

const iso = (d: Date) => d.toISOString();

export const keys = {
  product: (id: string): ItemKey => ({ pk: `PRODUCT#${assertId(id)}`, sk: "META" }),
  productGsi1: (status: string, id: string) => ({ GSI1PK: "PRODUCTS" as const, GSI1SK: `STATUS#${status}#SLUG#${assertId(id)}` }),
  productGsi2: (category: string, id: string) => ({ GSI2PK: `CATEGORY#${category}`, GSI2SK: `SLUG#${assertId(id)}` }),
  productType: (id: string): ItemKey => ({ pk: "PRODUCT_TYPES", sk: `TYPE#${assertId(id)}` }),
  variant: (productId: string, variantKeyOrSize: string | number): ItemKey => {
    let suffix: string;
    if (typeof variantKeyOrSize === "number") {
      if (!Number.isInteger(variantKeyOrSize) || variantKeyOrSize <= 0 || variantKeyOrSize > 10000) {
        throw new InvalidKeyError("Invalid size");
      }
      suffix = String(variantKeyOrSize).padStart(5, "0");
    } else {
      suffix = assertId(variantKeyOrSize, "variantKey");
    }
    return { pk: `PRODUCT#${assertId(productId)}`, sk: `VARIANT#${suffix}` };
  },
  stockEntry: (productId: string, at: Date, uid: string): ItemKey => ({
    pk: `PRODUCT#${assertId(productId)}`,
    sk: `STOCK#${iso(at)}#${assertId(uid, "uid")}`,
  }),
  order: (id: string): ItemKey => ({ pk: `ORDER#${assertId(id)}`, sk: "META" }),
  /** Order listing (Admin → Orders) on the existing GSI1 (no new index). */
  orderGsi1: (createdAtIso: string, id: string) => ({ GSI1PK: "ORDERS" as const, GSI1SK: `CREATED#${createdAtIso}#${assertId(id)}` }),
  /** Orders by status (Admin status tabs) on the existing GSI2 (no new index). */
  orderGsi2: (status: string, createdAtIso: string, id: string) => ({
    GSI2PK: `ORDER_STATUS#${assertId(status, "status")}`,
    GSI2SK: `CREATED#${createdAtIso}#${assertId(id)}`,
  }),
  orderEvent: (orderId: string, at: string, uid: string): ItemKey => ({ pk: `ORDER#${assertId(orderId)}`, sk: `EVENT#${at}#${assertId(uid, "uid")}` }),
  returnRequest: (orderId: string, returnId: string): ItemKey => ({ pk: `ORDER#${assertId(orderId)}`, sk: `RETURN#${assertId(returnId, "returnId")}` }),
  returnsGsi1: (requestedAtIso: string, returnId: string) => ({ GSI1PK: "RETURNS" as const, GSI1SK: `REQUESTED#${requestedAtIso}#${assertId(returnId, "returnId")}` }),
  checkoutKey: (keyHash: string): ItemKey => ({ pk: `CHECKOUT#${assertId(keyHash, "checkoutKey")}`, sk: "META" }),
  razorpayOrder: (razorpayOrderId: string): ItemKey => ({ pk: `RZP_ORDER#${assertId(razorpayOrderId, "razorpayOrderId")}`, sk: "META" }),
  webhookEvent: (eventId: string): ItemKey => ({ pk: `RZP_EVENT#${assertId(eventId, "eventId")}`, sk: "META" }),
  rateLimit: (scope: string, subjectHash: string, windowStart: number): ItemKey => ({
    pk: `RATELIMIT#${assertId(scope, "scope")}#${assertId(subjectHash, "subject")}`,
    sk: `W#${Math.floor(windowStart)}`,
  }),
  customer: (id: string): ItemKey => ({ pk: `CUSTOMER#${assertId(id)}`, sk: "PROFILE" }),
  customerPartition: (id: string): string => `CUSTOMER#${assertId(id)}`,
  customerOrder: (customerId: string, createdAtIso: string, orderId: string): ItemKey => ({
    pk: `CUSTOMER#${assertId(customerId)}`,
    sk: `ORDER#${createdAtIso}#${assertId(orderId)}`,
  }),
  /** Customer listing (Admin → Customers) on the existing GSI1, most recent order first. */
  customerGsi1: (lastOrderAtIso: string, id: string) => ({ GSI1PK: "CUSTOMERS" as const, GSI1SK: `LAST_ORDER#${lastOrderAtIso}#${assertId(id)}` }),
  content: (section: string, state: "PUBLISHED" | "DRAFT"): ItemKey => ({ pk: `CONTENT#${assertId(section, "section")}`, sk: state }),
  settings: (name: "STORE" | "SHIPPING" | "SOCIAL" | "CONTACT" | "RETURNS"): ItemKey => ({ pk: "SETTINGS", sk: name }),
  promo: (id: string): ItemKey => ({ pk: `PROMO#${assertId(id)}`, sk: "META" }),
  media: (id: string): ItemKey => ({ pk: `MEDIA#${assertId(id)}`, sk: "META" }),
  /** Media library listing on the existing GSI1 (no new index). */
  mediaGsi1: (uploadedAtIso: string, id: string) => ({ GSI1PK: "MEDIA" as const, GSI1SK: `UPLOADED#${uploadedAtIso}#${assertId(id)}` }),
  contentEntry: (module: string, id: string): ItemKey => ({ pk: `CONTENT#${assertId(module, "module")}`, sk: `ENTRY#${assertId(id)}` }),
  contentPartition: (module: string): string => `CONTENT#${assertId(module, "module")}`,
  stats: (): ItemKey => ({ pk: "STATS", sk: "COUNTERS" }),
  audit: (at: Date, uid: string): ItemKey => ({
    pk: `AUDIT#${iso(at).slice(0, 7)}`,
    sk: `${iso(at)}#${assertId(uid, "uid")}`,
  }),
  auditPartition: (at: Date): string => `AUDIT#${iso(at).slice(0, 7)}`,
} as const;

/** Prefixes for sort-key range queries within a partition. */
export const SK_PREFIX = {
  productType: "TYPE#",
  variant: "VARIANT#",
  stock: "STOCK#",
  orderItem: "ITEM#",
  orderEvent: "EVENT#",
  returnRequest: "RETURN#",
  customerOrder: "ORDER#",
  contentEntry: "ENTRY#",
} as const;
