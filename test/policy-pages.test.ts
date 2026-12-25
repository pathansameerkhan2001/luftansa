/**
 * Stage 5: customer policy pages. Five pages (Shipping, Cancellation & Refund,
 * Returns, Privacy, Terms), each with a route, a CMS module and default text
 * that matches how the website actually works, without invented commitments.
 */
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { FAQS } from "@/data/faqs";
import { getCmsModule } from "@/lib/cms/registry";
import { POLICY_DEFAULTS, POLICY_DETAILS_NEEDED, POLICY_KEYS, POLICY_LABEL, POLICY_MODULES, POLICY_ROUTE, policyPayloadSchema, resolvePolicy } from "@/lib/cms/modules/policy-pages";
import { ADMIN_TRANSITIONS } from "@/lib/orders/lifecycle";
import { returnSettingsSchema } from "@/lib/orders/schemas";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (p: string) => readFileSync(path.join(ROOT, p), "utf8");
const text = (k: (typeof POLICY_KEYS)[number]) => JSON.stringify(POLICY_DEFAULTS[k]);

console.log("--- Policy pages (stage 5) ---");

console.log("1. Five policy pages, each with a route and a CMS module...");
{
  assert.deepEqual([...POLICY_KEYS], ["shipping", "cancellation", "returns", "privacy", "terms"]);
  assert.equal(POLICY_ROUTE.cancellation, "/cancellation-and-refund-policy");
  assert.equal(POLICY_LABEL.cancellation, "Cancellation & Refund Policy");
  for (const k of POLICY_KEYS) {
    const page = path.join("src/app", POLICY_ROUTE[k].slice(1), "page.tsx");
    assert.ok(existsSync(path.join(ROOT, page)), `${page} exists`);
    const src = read(page);
    assert.match(src, new RegExp(`<PolicyPage policy="${k}" />`), `${page} renders the shared policy layout`);
    assert.match(src, new RegExp(`policyMetadata\\("${k}"\\)`));
    assert.equal(getCmsModule(`policy-${k}`)?.id, POLICY_MODULES[k].id, `${k} registered (Admin → Policy Pages)`);
    assert.ok(POLICY_DETAILS_NEEDED[k].length > 0, `${k}: open business decisions listed for the admin`);
  }
  assert.equal(new Set(Object.values(POLICY_ROUTE)).size, POLICY_KEYS.length, "routes are unique");
  console.log("   ✓ shipping, cancellation & refund, returns, privacy, terms");
}

console.log("2. Defaults are valid and make no unconfirmed commitments...");
{
  for (const k of POLICY_KEYS) {
    assert.ok(policyPayloadSchema.safeParse(POLICY_DEFAULTS[k]).success, `${k} default valid`);
    assert.equal(resolvePolicy(k, { source: "fallback", items: [] })?.title, POLICY_LABEL[k], `${k}: default shown until published`);
    const t = text(k).toLowerCase();
    for (const banned of ["within", "business days", "working days", " days", "hours", "free delivery", "free shipping", "refund will", "guarantee", "cash on delivery", "jurisdiction", "gst", "registered", "all of india", "pan india", "100%"]) {
      assert.ok(!t.includes(banned), `${k} default must not state "${banned}"`);
    }
    assert.doesNotMatch(t, /\b\d+\s*(day|week|hour)/, `${k}: no timelines`);
    // A receipt is never called a tax invoice.
    for (const m of t.matchAll(/.{0,12}tax invoice/g)) assert.match(m[0], /not a tax invoice/, `${k}: "${m[0]}"`);
    assert.ok(!/invoice/.test(t.replace(/not a tax invoice/g, "")), `${k}: no invoice claims`);
  }
  console.log("   ✓ no timelines, windows, eligibility, legal or tax claims");
}

console.log("3. Ordering is online only, paid through Razorpay...");
{
  for (const k of ["shipping", "cancellation", "terms"] as const) {
    const t = text(k);
    assert.match(t, /All orders are placed and paid online\..*Razorpay.*Payment on delivery is not accepted\./, `${k}: online orders only, through Razorpay, no COD`);
    assert.doesNotMatch(t, /Order on WhatsApp|WhatsApp orders:|two ways/i, `${k}: no WhatsApp ordering`);
  }
  for (const k of POLICY_KEYS) {
    assert.doesNotMatch(text(k), /Nothing is charged on this website\.|does not take payments|Orders are placed on WhatsApp\./, `${k}: no outdated WhatsApp-only wording`);
  }
  const c = POLICY_DEFAULTS.cancellation.sections.map((s) => s.heading);
  assert.ok(c.includes("Refunds for online payments (Razorpay)") && c.includes("Orders placed earlier on WhatsApp"), "online refunds, plus a note for earlier WhatsApp orders");
  assert.match(text("cancellation"), /not refunded through Razorpay/);
  assert.match(text("privacy"), /processed by Razorpay/);
  assert.match(text("privacy"), /do not receive or store your card number/);
  console.log("   ✓ every page that describes ordering says online only, no COD");
}

console.log("4. Wording matches the order system...");
{
  // "An order cannot be cancelled once it has been handed to the courier."
  assert.match(text("cancellation"), /cannot be cancelled once it has been handed to the courier/);
  for (const s of ["SHIPPED", "OUT_FOR_DELIVERY", "DELIVERED"] as const) assert.ok(!ADMIN_TRANSITIONS[s].includes("CANCELLED"), `${s} cannot be cancelled`);
  for (const s of ["CONFIRMED", "PROCESSING", "PACKED"] as const) assert.ok(ADMIN_TRANSITIONS[s].includes("CANCELLED"), `${s} can be cancelled by the team`);
  // Cancellation is decided by the team, never promised.
  assert.match(text("cancellation"), /Our team will confirm whether your order can be cancelled/);
  // Online confirmation only after verified payment (PENDING_PAYMENT never becomes CONFIRMED by an admin).
  assert.ok(!ADMIN_TRANSITIONS.PENDING_PAYMENT.includes("CONFIRMED"));
  assert.match(text("terms"), /confirmed only after Razorpay confirms your payment/);
  // No return period is configured, so none is stated.
  assert.equal(returnSettingsSchema.parse({}).windowDays, null);
  // The customer-facing site has no sign-in: the privacy text says so.
  assert.match(read("src/lib/customer/account.ts"), /getCustomerSession\(\): Promise<CustomerSession \| null> \{\s*return null;/);
  assert.match(text("privacy"), /without creating an account/);
  console.log("   ✓ cancellation, confirmation, returns and accounts as implemented");
}

console.log("5. FAQs no longer contradict online payments...");
{
  const all = FAQS.map((f) => f.answer).join(" ");
  assert.doesNotMatch(all, /Nothing is charged on this website\./);
  assert.match(FAQS.find((f) => f.id === "payments")!.answer, /Razorpay/);
  assert.match(FAQS.find((f) => f.id === "order")!.answer, /Razorpay.*confirmed as soon as your payment is verified.*cash on delivery is not available/);
  assert.doesNotMatch(all, /Order on WhatsApp|WhatsApp orders/, "no WhatsApp ordering in the FAQs");
  assert.match(FAQS.find((f) => f.id === "delivery-returns")!.answer, /Cancellation & Refund Policy/);
  console.log("   ✓ order, payment and delivery answers updated");
}

console.log("✓ Policy page tests passed");
