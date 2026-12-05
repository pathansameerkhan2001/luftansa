/**
 * Stock changes for orders, as version-checked writes to the product variant
 * items. They are returned as transaction operations so the caller commits
 * them in the SAME transaction as the order change: either both happen or
 * neither does, and a concurrent change to a variant (another order, an admin
 * edit) cancels the transaction instead of being overwritten (no overselling,
 * no double deduction).
 */
import { keys } from "../db/keys";
import type { Repository, TransactOperation } from "../db/repository";
import { productVariantItemSchema, type ProductVariantItem } from "../db/schemas";
import type { OrderLine, StockDeduction } from "./schemas";

export interface StockPlan {
  ops: TransactOperation[];
  /** What is taken (deduction) or given back (restore), per variant. */
  applied: StockDeduction[];
  /** Lines whose stock was short (deduction) or whose variant no longer exists (restore). */
  problems: string[];
  productIds: string[];
}

const variantKey = (productId: string, variantSk: string) => ({ pk: keys.product(productId).pk, sk: variantSk });

/** Merges entries for the same variant (a transaction may write each item only once). */
function merge<T extends { productId: string; variantSk: string; quantity: number }>(entries: readonly T[], label: (e: T) => string) {
  const out = new Map<string, { productId: string; variantSk: string; quantity: number; label: string }>();
  for (const e of entries) {
    const k = `${e.productId}|${e.variantSk}`;
    const prev = out.get(k);
    out.set(k, { productId: e.productId, variantSk: e.variantSk, quantity: (prev?.quantity ?? 0) + e.quantity, label: prev?.label ?? label(e) });
  }
  return [...out.values()];
}

/**
 * Stock to take for an order's lines. Variants without a stock level are not
 * tracked and are skipped.
 * - strict (admin confirming a WhatsApp order): any shortage is a problem and
 *   no operation is planned; the caller refuses the change.
 * - not strict (a payment already captured): takes what is there (never below
 *   0) and reports the shortage for the admin.
 */
export async function planStockDeduction(repo: Repository, lines: readonly OrderLine[], nowIso: string, options: { strict: boolean }): Promise<StockPlan> {
  const ops: TransactOperation[] = [];
  const applied: StockDeduction[] = [];
  const problems: string[] = [];
  for (const line of merge(lines, (l) => `${l.productName} ${l.sizeLabel}`)) {
    const variant = await repo.get(variantKey(line.productId, line.variantSk), productVariantItemSchema);
    if (!variant || variant.stockQuantity === undefined) continue;
    if (variant.stockQuantity < line.quantity) problems.push(`${line.label}: ordered ${line.quantity}, in stock ${variant.stockQuantity}`);
    const taken = Math.min(line.quantity, variant.stockQuantity);
    applied.push({ productId: line.productId, variantSk: line.variantSk, quantity: taken });
    if (taken > 0) ops.push(variantWrite(variant, variant.stockQuantity - taken, nowIso));
  }
  if (options.strict && problems.length > 0) return { ops: [], applied: [], problems, productIds: [] };
  return { ops, applied, problems, productIds: [...new Set(applied.filter((a) => a.quantity > 0).map((a) => a.productId))] };
}

/** Gives back exactly what an order took (its recorded deductions). */
export async function planStockRestore(repo: Repository, deductions: readonly StockDeduction[], nowIso: string): Promise<StockPlan> {
  const ops: TransactOperation[] = [];
  const applied: StockDeduction[] = [];
  const problems: string[] = [];
  for (const d of merge(deductions.filter((x) => x.quantity > 0), (x) => `${x.productId} (${x.variantSk})`)) {
    const variant = await repo.get(variantKey(d.productId, d.variantSk), productVariantItemSchema);
    if (!variant) {
      problems.push(`${d.label}: the size no longer exists, ${d.quantity} not restored`);
      continue;
    }
    applied.push({ productId: d.productId, variantSk: d.variantSk, quantity: d.quantity });
    ops.push(variantWrite(variant, (variant.stockQuantity ?? 0) + d.quantity, nowIso));
  }
  return { ops, applied, problems, productIds: [...new Set(applied.map((a) => a.productId))] };
}

function variantWrite(variant: ProductVariantItem, stockQuantity: number, nowIso: string): TransactOperation {
  const item: ProductVariantItem = { ...variant, stockQuantity, version: variant.version + 1, updatedAt: nowIso };
  return {
    type: "put",
    item,
    schema: productVariantItemSchema,
    condition: "exists_version",
    expectedVersion: variant.version,
  };
}
