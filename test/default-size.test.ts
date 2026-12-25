import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PRODUCTS, sprayOptions, rollOnOptions } from "@/data/products";
import type { ProductVariantItem } from "@/lib/db/schemas";
import { PREFERRED_SIZE_ML, defaultOption, optionSize } from "@/lib/storefront/default-option";
import { toStorefrontOptions } from "@/lib/storefront/products";

const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");

console.log("--- Testing default product size (30 ml) ---");

type O = { id: string; label: string; priceInr: number; capacity?: number; unit?: string; stockQuantity?: number };
const ml = (n: number, extra: Partial<O> = {}): O => ({ id: `${n}ml`, label: `${n} ml`, priceInr: n * 10, capacity: n, unit: "ml", ...extra });
const ids = (os: readonly O[]) => defaultOption(os)?.id;

console.log("1. 30 ml when offered, whatever the configured order...");
{
  assert.equal(PREFERRED_SIZE_ML, 30);
  assert.equal(ids([ml(30), ml(50), ml(100)]), "30ml");
  assert.equal(ids([ml(100), ml(50), ml(30)]), "30ml", "100 ml listed first (the old default) → still 30 ml");
  assert.equal(ids([ml(50), ml(30), ml(100)]), "30ml");
  assert.equal(ids([ml(8), ml(30), ml(100)]), "30ml", "30 ml wins even when a smaller size exists");
  console.log("   ✓ 30/50/100 in any order → 30 ml");
}

console.log("2. Otherwise the smallest size...");
{
  assert.equal(ids([ml(100), ml(50)]), "50ml", "50 + 100 → 50 ml");
  assert.equal(ids([ml(100)]), "100ml", "single size");
  assert.equal(ids([ml(10)]), "10ml", "roll-on");
  assert.equal(ids([ml(100), ml(20), ml(50)]), "20ml");
  assert.equal(ids([{ id: "a", label: "50 g", priceInr: 1, capacity: 50, unit: "g" }, { id: "b", label: "20 g", priceInr: 1, capacity: 20, unit: "g" }]), "b", "non-ml units: smallest amount");
  assert.equal(ids([{ id: "oz", label: "1 oz", priceInr: 1, capacity: 1, unit: "oz" }, ml(50)]), "oz", "1 oz (≈29.6 ml) ≈ 30 ml");
  assert.equal(ids([{ id: "a", label: "100 ML", priceInr: 1 }, { id: "b", label: "30ml", priceInr: 1 }]), "b", "no numeric size: read from the label");
  assert.equal(ids([{ id: "x", label: "Large", priceInr: 1 }, { id: "y", label: "Small", priceInr: 1 }]), "x", "size unknown: first configured option (unchanged behaviour)");
  assert.equal(ids([]), undefined);
  assert.deepEqual(optionSize({ label: "8 ml roll-on" }), { value: 8, ml: true });
  console.log("   ✓ no 30 ml → smallest (ml, oz, g, labels); unknown sizes keep the first option");
}

console.log("3. Sold-out sizes are skipped while another is in stock...");
{
  assert.equal(ids([ml(30, { stockQuantity: 0 }), ml(50, { stockQuantity: 4 }), ml(100)]), "50ml", "30 ml sold out → next smallest in stock");
  assert.equal(ids([ml(30, { stockQuantity: 2 }), ml(50)]), "30ml");
  assert.equal(ids([ml(30, { stockQuantity: 0 }), ml(50, { stockQuantity: 0 })]), "30ml", "everything sold out: 30 ml (page shows Out of stock)");
  console.log("   ✓ sold-out 30 ml falls back to the smallest available size");
}

console.log("4. Every option source carries its size; prices untouched...");
{
  const variant = (id: string, capacity: number | undefined, priceInr: number, extra: Partial<ProductVariantItem> = {}) =>
    ({ pk: "PRODUCT#x", sk: `VARIANT#${id}`, id, capacity, unit: "ml", priceInr, status: "ACTIVE", sortOrder: 0, ...extra }) as unknown as ProductVariantItem;
  const opts = toStorefrontOptions([variant("v100", 100, 1000, { sortOrder: 0 }), variant("v50", 50, 630, { sortOrder: 1 }), variant("v30", 30, 400, { sortOrder: 2 })]);
  assert.deepEqual(opts.map((o) => o.id), ["v100", "v50", "v30"], "configured order kept (all sizes still shown and selectable)");
  assert.deepEqual(opts.map((o) => [o.capacity, o.unit, o.priceInr]), [[100, "ml", 1000], [50, "ml", 630], [30, "ml", 400]]);
  assert.equal(defaultOption(opts)?.id, "v30");
  assert.equal(defaultOption(opts)?.priceInr, 400, "the default carries its own price");
  const legacy = toStorefrontOptions([variant("a", undefined, 1000, { sizeMl: 100 } as Partial<ProductVariantItem>), variant("b", undefined, 400, { sizeMl: 30 } as Partial<ProductVariantItem>)]);
  assert.equal(defaultOption(legacy)?.id, "b", "legacy sizeMl variants");
  const inactive = toStorefrontOptions([variant("v30", 30, 400, { status: "INACTIVE" } as Partial<ProductVariantItem>), variant("v50", 50, 630), variant("v100", 100, 1000)]);
  assert.equal(defaultOption(inactive)?.id, "v50", "inactive 30 ml is not offered → smallest offered");

  const spray = sprayOptions(PRODUCTS.find((p) => p.slug === "black-velvet")!);
  assert.deepEqual(spray.map((o) => [o.id, o.priceInr]), [["30ml", 400], ["50ml", 630], ["100ml", 1000]], "standard prices unchanged");
  assert.equal(defaultOption(spray)?.id, "30ml");
  assert.equal(defaultOption(rollOnOptions({ slug: "r", name: "R", variants: [{ label: "8 ml", priceInr: 299 }] }))?.label, "8 ml");
  console.log("   ✓ DynamoDB variants (capacity and legacy sizeMl), static spray and roll-on options");
}

console.log("5. The bag receives the selected size and its own price...");
{
  const pdp = readFileSync(new URL("../src/components/product/ProductPurchase.tsx", import.meta.url), "utf8");
  assert.match(pdp, /dispatchAddToCart\(\{\s*slug,\s*name,\s*optionId: selected\.id,\s*optionLabel: selected\.label,\s*priceInr: selected\.priceInr,\s*quantity,/, "selected size, its price and the quantity go to the bag");
  assert.match(pdp, /const selected = options\.find\(\(o\) => o\.id === optionId\) \?\? defaultOption\(options\);/, "default size until the shopper chooses one");
  console.log("   ✓ default and manually chosen sizes reach the bag with their own price");
}

console.log("6. Wiring: every storefront default goes through defaultOption...");
{
  const pdp = read("src/components/product/ProductPurchase.tsx");
  assert.match(pdp, /useState\(\(\) => \(\{ slug, optionId: defaultOption\(options\)\?\.id \}\)\)/, "product page: default size");
  assert.match(pdp, /choice\.slug === slug \? choice\.optionId : undefined/, "a different product starts from its own default");
  assert.doesNotMatch(pdp, /options\[0\]/, "no first-option default left");
  const best = read("src/components/bestsellers/BestSellersShowcase.tsx");
  assert.match(best, /defaultOption\(i\.options\)/, "Best Sellers: default size per fragrance");
  assert.doesNotMatch(best, /options\.length - 1\]/, "no largest-size default left");
  assert.match(read("src/lib/cms/modules/home-collections.ts"), /if \(size === "default"\) return defaultOption\(options\);/, "homepage collection cards");
  console.log("   ✓ product page, Best Sellers, homepage collection cards");
}

console.log("All default product size tests passed.");
