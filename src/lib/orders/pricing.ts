/**
 * Server-side cart pricing. The only source of prices, stock and product
 * availability is the product catalogue in DynamoDB; the browser sends
 * product IDs, variant IDs and quantities only.
 *
 * Pure apart from the injected product loader, so it is unit-testable.
 */
import { displayName, FORMAT_LABEL, productFormat } from "@/lib/catalogue/product-format";
import type { ProductItem, ProductVariantItem } from "../db/schemas";
import { MAX_QTY } from "@/lib/storefront/quantity";
import { DELIVERY_FEE_PAISE, MAX_CART_LINES, type CartLineInput, type OrderLine } from "./schemas";

export interface ProductWithVariantsLike {
  product: ProductItem;
  variants: ProductVariantItem[];
}
export type ProductLoader = (productId: string) => Promise<ProductWithVariantsLike | null>;

export type CartIssueCode = "product_unavailable" | "size_unavailable" | "out_of_stock" | "insufficient_stock" | "quantity_limit";

export interface CartIssue {
  productId: string;
  variantId: string;
  code: CartIssueCode;
  message: string;
  /** Units that can still be ordered, when stock is limited. */
  available?: number;
}

export interface PricedCart {
  lines: OrderLine[];
  issues: CartIssue[];
  subtotalPaise: number;
  deliveryPaise: number;
  totalPaise: number;
}

/** Stable variant ID, exactly as the storefront shows it (src/lib/storefront/products.ts). */
export function variantIdOf(v: ProductVariantItem): string {
  return v.id ?? v.sk.replace("VARIANT#", "");
}

function sizeLabelOf(v: ProductVariantItem): string {
  const capacity = v.capacity ?? v.sizeMl;
  return v.label || (capacity !== undefined ? `${capacity} ${v.unit ?? "ml"}` : variantIdOf(v));
}

/** Merges repeated product/size lines (quantities add up, capped at the per-line limit). */
export function mergeCartLines(lines: readonly CartLineInput[]): CartLineInput[] {
  const merged = new Map<string, CartLineInput>();
  for (const l of lines) {
    const k = `${l.productId}\u0000${l.variantId}`;
    const prev = merged.get(k);
    merged.set(k, prev ? { ...prev, quantity: prev.quantity + l.quantity } : { ...l });
  }
  return [...merged.values()];
}

/**
 * Prices a cart from the catalogue. Lines that cannot be sold are reported in
 * `issues` and left out of the totals; a checkout must be refused whenever
 * `issues` is not empty.
 */
export async function priceCart(input: readonly CartLineInput[], loadProduct: ProductLoader): Promise<PricedCart> {
  const lines: OrderLine[] = [];
  const issues: CartIssue[] = [];
  const requested = mergeCartLines(input).slice(0, MAX_CART_LINES);
  const cache = new Map<string, Promise<ProductWithVariantsLike | null>>();

  for (const req of requested) {
    if (!cache.has(req.productId)) cache.set(req.productId, loadProduct(req.productId));
    const found = await cache.get(req.productId)!;
    const base = { productId: req.productId, variantId: req.variantId };

    if (!found || found.product.status !== "ACTIVE") {
      issues.push({ ...base, code: "product_unavailable", message: "This fragrance is no longer available." });
      continue;
    }
    const variant = found.variants.find((v) => variantIdOf(v) === req.variantId);
    if (!variant || variant.status !== "ACTIVE") {
      issues.push({ ...base, code: "size_unavailable", message: "This size is no longer available." });
      continue;
    }
    if (req.quantity > MAX_QTY) {
      issues.push({ ...base, code: "quantity_limit", message: `You can order up to ${MAX_QTY} of each size.`, available: MAX_QTY });
      continue;
    }
    const stock = variant.stockQuantity;
    if (stock !== undefined && stock <= 0) {
      issues.push({ ...base, code: "out_of_stock", message: "This size is out of stock.", available: 0 });
      continue;
    }
    if (stock !== undefined && stock < req.quantity) {
      issues.push({ ...base, code: "insufficient_stock", message: `Only ${stock} left in this size.`, available: stock });
      continue;
    }
    if (!Number.isInteger(variant.priceInr) || variant.priceInr < 1) {
      issues.push({ ...base, code: "size_unavailable", message: "This size is not available for online orders." });
      continue;
    }

    const { product } = found;
    const unitPricePaise = variant.priceInr * 100;
    const format = productFormat(product.productTypeId);
    lines.push({
      productId: product.id,
      variantId: req.variantId,
      variantSk: variant.sk,
      productName: displayName(product.name, product.productTypeId),
      fragrance: product.name,
      productType: product.productTypeName ?? (format === "other" ? product.category : FORMAT_LABEL[format]),
      sizeLabel: sizeLabelOf(variant),
      unitPricePaise,
      quantity: req.quantity,
      lineTotalPaise: unitPricePaise * req.quantity,
    });
  }

  const subtotalPaise = lines.reduce((sum, l) => sum + l.lineTotalPaise, 0);
  const deliveryPaise = DELIVERY_FEE_PAISE;
  return { lines, issues, subtotalPaise, deliveryPaise, totalPaise: subtotalPaise + deliveryPaise };
}
