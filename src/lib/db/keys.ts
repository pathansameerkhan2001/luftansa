/**
 * Single-table key design for `luftansa-store` (pk/sk, both strings).
 *
 *   PRODUCT#<id>   META | VARIANT#<ml> | STOCK#<iso>#<uid>
 *   ORDER#<id>     META | ITEM#<n> | EVENT#<iso>#<uid>   (+ GSI1: ORDERS / CREATED#<iso>#<id>)
 *   CHECKOUT#<sha256 of the client idempotency key>  META   (one order per checkout attempt)
 *   RZP_ORDER#<razorpay order id>  META   (Razorpay order -> our order)
 *   RZP_EVENT#<webhook event id>   META   (processed webhook events, idempotency)
 *   RATELIMIT#<scope>#<ip hash>    W#<window start>
 *   CUSTOMER#<id>  PROFILE | ORDER#<iso>#<orderId>
 *   CONTENT#<module>  ENTRY#<id>        (CMS entries, Phase 3)
 *   CONTENT#<sec>  PUBLISHED | DRAFT | V#<n>  (reserved, unused)
 *   SETTINGS       STORE | SHIPPING | SOCIAL | CONTACT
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
  checkoutKey: (keyHash: string): ItemKey => ({ pk: `CHECKOUT#${assertId(keyHash, "checkoutKey")}`, sk: "META" }),
  razorpayOrder: (razorpayOrderId: string): ItemKey => ({ pk: `RZP_ORDER#${assertId(razorpayOrderId, "razorpayOrderId")}`, sk: "META" }),
  webhookEvent: (eventId: string): ItemKey => ({ pk: `RZP_EVENT#${assertId(eventId, "eventId")}`, sk: "META" }),
  rateLimit: (scope: string, subjectHash: string, windowStart: number): ItemKey => ({
    pk: `RATELIMIT#${assertId(scope, "scope")}#${assertId(subjectHash, "subject")}`,
    sk: `W#${Math.floor(windowStart)}`,
  }),
  customer: (id: string): ItemKey => ({ pk: `CUSTOMER#${assertId(id)}`, sk: "PROFILE" }),
  content: (section: string, state: "PUBLISHED" | "DRAFT"): ItemKey => ({ pk: `CONTENT#${assertId(section, "section")}`, sk: state }),
  settings: (name: "STORE" | "SHIPPING" | "SOCIAL" | "CONTACT"): ItemKey => ({ pk: "SETTINGS", sk: name }),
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
  customerOrder: "ORDER#",
  contentEntry: "ENTRY#",
} as const;
