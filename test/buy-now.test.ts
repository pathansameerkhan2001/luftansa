/**
 * Buy now: one product straight to checkout, independent of the shopping bag.
 * (Server pricing, stock and payment verification are shared with the bag: checkout.test.ts.)
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (f: string) => readFileSync(new URL(`../${f}`, import.meta.url), "utf8");

const storage = () => {
  const m = new Map<string, string>();
  return { m, getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) };
};
const local = storage();
const session = storage();
const g = globalThis as unknown as Record<string, unknown>;
const before = { window: g.window, sessionStorage: Object.getOwnPropertyDescriptor(globalThis, "sessionStorage") };
g.window = { localStorage: local, sessionStorage: session, addEventListener() {}, removeEventListener() {} };
Object.defineProperty(globalThis, "sessionStorage", { value: session, configurable: true, writable: true });

try {
  const { cart } = await import("../src/lib/cart/cart-store");
  const { buyNow } = await import("../src/lib/cart/buy-now-store");
  const { cartItemsPayload, checkoutKeyFor, confirmationHref, currentCheckoutKey, forgetCheckoutKey } = await import("../src/lib/cart/checkout-client");
  const edp = { productId: "black-velvet", variantId: "50ml", name: "Black Velvet", sizeLabel: "50 ml", priceInr: 630, maxQuantity: 10 };
  const rollOn = { productId: "black-velvet-roll-on", variantId: "8ml", name: "Black Velvet Roll-On", sizeLabel: "8 ml", priceInr: 199, maxQuantity: 3 };

  console.log("1. Buy now selection never touches the bag, and the bag never touches it...");
  cart.clear();
  cart.add({ ...edp, quantity: 2 });
  const bag = JSON.stringify(cart.lines());
  buyNow.set({ ...edp, quantity: 3 });
  buyNow.set({ ...edp, quantity: 3 });
  assert.deepEqual(cartItemsPayload(buyNow.lines()), [{ productId: "black-velvet", variantId: "50ml", quantity: 3 }], "exact size and quantity, not doubled by repeated clicks");
  assert.equal(JSON.stringify(cart.lines()), bag, "same product in the bag: unchanged");
  buyNow.set({ ...rollOn, quantity: 9 });
  assert.deepEqual(cartItemsPayload(buyNow.lines()), [{ productId: "black-velvet-roll-on", variantId: "8ml", quantity: 3 }], "a new choice replaces the last one; stock limit respected");
  buyNow.reconcile([{ productId: "black-velvet-roll-on", variantId: "8ml", priceInr: 249 }]);
  assert.equal(buyNow.lines()[0].priceInr, 249, "server price applied");
  assert.equal(JSON.stringify(cart.lines()), bag);
  assert.equal(JSON.parse(session.getItem("luftansa:buy-now:v1")!).length, 1, "saved for this tab (survives a refresh)");
  assert.ok(![...local.m.keys()].some((k) => k.includes("buy-now")), "not shared with other tabs");
  cart.clear();
  assert.equal(buyNow.lines().length, 1, "emptying the bag keeps the selection");
  cart.add({ ...edp, quantity: 1 });
  buyNow.clear();
  assert.equal(buyNow.lines().length, 0);
  assert.equal(session.getItem("luftansa:buy-now:v1"), null);
  assert.equal(cart.lines().length, 1, "a completed buy-now order keeps the bag");

  console.log("2. Each journey has its own payment attempt...");
  const bagKey = checkoutKeyFor("bag", "fp");
  const buyKey = checkoutKeyFor("buy-now", "fp");
  assert.notEqual(bagKey, buyKey, "never the same order");
  assert.equal(checkoutKeyFor("bag", "fp"), bagKey, "retry reuses the bag's order after a buy-now attempt");
  assert.equal(checkoutKeyFor("buy-now", "fp"), buyKey, "retry reuses the buy-now order (no duplicates)");
  assert.notEqual(checkoutKeyFor("buy-now", "other"), buyKey, "a changed selection is a new order");
  forgetCheckoutKey("buy-now");
  assert.equal(currentCheckoutKey("buy-now"), undefined);
  assert.equal(currentCheckoutKey("bag"), bagKey);
  assert.equal(confirmationHref("LF-1", "k", "bag"), "/checkout/confirmation/LF-1?k=k");
  assert.equal(confirmationHref("LF-1", "k", "buy-now"), "/checkout/confirmation/LF-1?k=k&from=buy-now");
} finally {
  if (before.window === undefined) delete g.window;
  else g.window = before.window;
  if (before.sessionStorage) Object.defineProperty(globalThis, "sessionStorage", before.sessionStorage);
  else delete g.sessionStorage;
}

console.log("3. Wiring: product page → shared checkout...");
const pdp = read("src/components/product/ProductPurchase.tsx");
assert.match(pdp, /buyNow\.set\(\{\s*productId: slug,\s*variantId: selected\.id,\s*name,\s*sizeLabel: selected\.label,\s*priceInr: selected\.priceInr,\s*quantity,/, "selected product, size, price and quantity");
assert.match(pdp, /if \(!selected \|\| soldOut\) return;\s*buyNow\.set/, "sold-out sizes cannot be bought");
assert.match(pdp, /router\.push\(BUY_NOW_HREF\)/);
assert.equal(pdp.match(/<BuyNowButton /g)?.length, 2, "main buttons and the sticky mobile bar");
assert.match(read("src/lib/routes.ts"), /BUY_NOW_HREF = "\/checkout\/buy-now"/);
assert.match(read("src/app/checkout/buy-now/page.tsx"), /<CheckoutView source="buy-now" \/>/, "the existing checkout, not a second one");
const secrets = /RAZORPAY_KEY_SECRET|RAZORPAY_WEBHOOK_SECRET|keySecret|webhookSecret|whatsapp/i;
assert.doesNotMatch(read("src/lib/cart/buy-now-store.ts"), secrets);
console.log("Buy now tests passed.");
