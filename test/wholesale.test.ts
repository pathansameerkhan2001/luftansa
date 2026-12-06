import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { CONTACT, whatsappHref } from "@/data/store";
import { verifiedWholesaleDocuments, WHOLESALE_DOCUMENTS, type WholesaleDocument } from "@/data/wholesale-documents";
import {
  composeWholesaleEnquiry,
  isWholesaleCollection,
  validateWholesaleEnquiry,
  WHOLESALE_DOCUMENTS_MESSAGE,
  WHOLESALE_WHATSAPP_MESSAGE,
  type WholesaleEnquiry,
} from "@/lib/storefront/wholesale";

const read = (f: string) => readFileSync(new URL(`../${f}`, import.meta.url), "utf8");

console.log("--- Fragrance Oils Wholesale page ---");

console.log("1. Only the wholesale collection gets the landing page...");
{
  assert.ok(isWholesaleCollection({ slug: "fragrance-oils-wholesale", name: "Fragrance Oils Wholesale" }));
  assert.ok(isWholesaleCollection({ slug: "oils", name: "Fragrance Oils Wholesale" }), "by name");
  assert.ok(isWholesaleCollection({ slug: "wholesale", name: "Bulk" }), "by web address");
  for (const c of [{ slug: "air-freshener", name: "Air Freshener" }, { slug: "car-freshener", name: "Car Freshener" }, { slug: "roll-on", name: "Roll-On" }]) {
    assert.equal(isWholesaleCollection(c), false, `${c.name} keeps the plain listing`);
  }
  const page = read("src/app/collections/[slug]/page.tsx");
  assert.match(page, /if \(isWholesaleCollection\(collection\)\) \{[\s\S]*<WholesaleLanding[\s\S]*\}\s*return <CollectionListing collection=\{collection\} products=\{products\} \/>;/, "every other collection is unchanged");
  assert.match(page, /if \(collection\.linkTo\) redirect\(collection\.linkTo\);[\s\S]*isWholesaleCollection/, "a collection that opens another page still redirects first");
  console.log("   ✓ wholesale by name or web address; Roll-On, Air and Car Freshener unchanged");
}

console.log("2. Copy and WhatsApp: as supplied, the configured store number...");
{
  assert.equal(WHOLESALE_WHATSAPP_MESSAGE, "Hello Luftansa Fragrances, I am interested in your wholesale fragrance oils. Please share product details, bulk pricing and partnership information.");
  const href = new URL(whatsappHref(WHOLESALE_WHATSAPP_MESSAGE));
  assert.equal(href.origin + href.pathname, `https://wa.me/${CONTACT.phoneDigits}`, "the existing store number, no new one");
  assert.equal(href.searchParams.get("text"), WHOLESALE_WHATSAPP_MESSAGE);
  assert.doesNotMatch(WHOLESALE_DOCUMENTS_MESSAGE, /certif|ISO|licen/i, "asking for documents claims nothing");
  const landing = read("src/components/wholesale/WholesaleLanding.tsx");
  for (const text of [
    "Premium Fragrance Oils for Businesses, Manufacturers &amp; Wholesale Partners.",
    "Discover quality fragrance oils crafted for diverse applications. We welcome wholesale enquiries, bulk purchasing discussions and long-term business partnerships.",
    "Enquire on WhatsApp",
    "Discuss Wholesale Partnership",
    "Quality &amp; Infrastructure",
    "Built on Quality, Consistency &amp; Care",
    "We focus on quality-driven processes, reliable infrastructure and careful handling to support our fragrance oil wholesale partnerships.",
    "Wholesale &amp; Business Partnerships",
    "Looking for a reliable fragrance oil supply partner? Connect with our team to discuss bulk requirements, product availability, pricing and long-term business opportunities.",
    "Chat with Our Wholesale Team",
    "Discuss your requirements directly with us.",
    "Documentation available on request",
  ]) {
    assert.ok(landing.includes(text), `copy: ${text}`);
  }
  assert.match(landing, /\{collection\.name\}/, "heading: the collection's name (Fragrance Oils Wholesale)");
  assert.doesNotMatch(landing, /wa\.me|\d{10}/, "no number in the page: whatsappHref only");
  assert.match(landing, /target="_blank" rel="noopener noreferrer"/);
  console.log("   ✓ supplied copy and message; store number through whatsappHref; new tab");
}

console.log("3. Image: the Media Library image, else the supplied photo; whole, no layout shift...");
{
  const landing = read("src/components/wholesale/WholesaleLanding.tsx");
  assert.match(landing, /collection\.imageKey\s*\?\s*\{ src: getAssetUrl\(collection\.imageKey\)/, "the collection image (Admin → Collections Menu, from the Media Library)");
  assert.match(landing, /width=\{width\} height=\{height\}/, "intrinsic size from the file's own shape (reserved space)");
  assert.match(landing, /object-contain/, "never cropped");
  assert.doesNotMatch(landing, /data-wholesale-image="media"[\s\S]{0,400}object-cover/, "no cover crop on the hero image");
  assert.match(landing, /collection\.imageAlt\?\.trim\(\) \|\|/, "the admin's alt text, with a fallback");
  // No Media Library image chosen: the photo Luftansa supplied, bundled with the site (never a logo panel).
  assert.match(landing, /data-wholesale-image="built-in"/);
  assert.doesNotMatch(landing, /data-wholesale-image="placeholder"|LOGO_WINDOW_STYLE|BRAND_ASSETS\.logo/, "the generic logo is not the wholesale image");
  const generated = read("src/data/wholesale-image.generated.ts");
  assert.match(generated, /"width": 1536,\s*"height": 1024/, "the supplied 1536×1024 photo, 3:2");
  for (const w of [480, 640, 960, 1280, 1536]) {
    const hash = /"hash": "([0-9a-f]{8})"/.exec(generated)![1];
    assert.ok(existsSync(new URL(`../public/images/wholesale/fragrance-oils-wholesale-${hash}-${w}.webp`, import.meta.url)), `${w}w variant is in public/`);
  }
  assert.match(landing, /srcSet=\{widths\.map/, "responsive variants");
  assert.match(landing, /width=\{width\}\s+height=\{height\}\s+loading="eager"\s+fetchPriority="high"/, "intrinsic size, loaded first");
  assert.match(landing, /BUILT_IN_ALT = "Luftansa fragrance oils in silver aluminium bottles/, "describes the photo");
  assert.match(read("next.config.ts"), /source: "\/images\/wholesale\/:file"/, "hashed files cached for a year");
  assert.doesNotMatch(landing, /unsplash|pexels|placehold\.co|placeholder\.com|picsum/i, "no stock or generated images");
  assert.match(read("src/app/collections/[slug]/page.tsx"), /getImageAspect\(collection\.imageKey\)/);
  console.log("   ✓ own aspect ratio, contain, alt text; supplied photo when none is chosen");
}

console.log("4. Quality & Infrastructure: nothing shown that is not verified...");
{
  assert.equal(WHOLESALE_DOCUMENTS.length, 0, "no documents until Luftansa supplies them");
  const doc: WholesaleDocument = { kind: "certificate", title: "Example", imageKey: "general/2026-12/1-x.png", imageAlt: "x" };
  assert.deepEqual(verifiedWholesaleDocuments([doc]), [], "unverified entries are never shown");
  assert.equal(verifiedWholesaleDocuments([{ ...doc, verified: { by: " ", on: "2026-12-06" } }]).length, 0, "blank verifier");
  assert.equal(verifiedWholesaleDocuments([{ ...doc, verified: { by: "Owner", on: "2026-12-06" } }]).length, 1);
  const landing = read("src/components/wholesale/WholesaleLanding.tsx");
  assert.match(landing, /documents = verifiedWholesaleDocuments\(\)/);
  assert.match(landing, /documents\.length \?[\s\S]*data-wholesale-documents-on-request/, "otherwise: Documentation available on request");
  for (const f of ["src/components/wholesale/WholesaleLanding.tsx", "src/components/wholesale/WholesaleEnquiryForm.tsx", "src/lib/storefront/wholesale.ts"]) {
    assert.doesNotMatch(read(f).replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, ""), /\bISO\b|certified|GMP|licen[cs]ed|approved by|lab(oratory)? (tested|report)/i, `${f}: no invented claims`);
  }
  console.log("   ✓ verified-only register (empty); neutral on-request message; no claims");
}

console.log("5. Enquiry form: validated, composed for WhatsApp, honest about delivery...");
{
  const ok: WholesaleEnquiry = { name: "Test Buyer", businessName: "Test Traders", whatsapp: "+91 98765 43210", email: "", quantity: "10 kg", message: "Oud oils, monthly." };
  assert.deepEqual(validateWholesaleEnquiry(ok), {});
  assert.deepEqual(Object.keys(validateWholesaleEnquiry({ name: "", businessName: "", whatsapp: "", email: "", quantity: "", message: "" })), ["name", "businessName", "whatsapp", "quantity", "message"], "email is optional");
  assert.ok(validateWholesaleEnquiry({ ...ok, whatsapp: "12345" }).whatsapp, "too short");
  assert.ok(validateWholesaleEnquiry({ ...ok, whatsapp: "98765 abc 43210" }).whatsapp, "letters");
  assert.ok(validateWholesaleEnquiry({ ...ok, whatsapp: "+44 20 7946 0958" }).whatsapp === undefined, "international numbers");
  assert.ok(validateWholesaleEnquiry({ ...ok, email: "nope" }).email);
  assert.ok(validateWholesaleEnquiry({ ...ok, message: "x".repeat(1001) }).message, "length limit");
  assert.ok(validateWholesaleEnquiry({ ...ok, name: "   " }).name, "whitespace is empty");
  const text = composeWholesaleEnquiry({ ...ok, email: "buyer@example.com" });
  assert.equal(text, "Hello Luftansa Fragrances, I would like to make a wholesale fragrance oil enquiry.\n\nName: Test Buyer\nBusiness name: Test Traders\nWhatsApp number: +91 98765 43210\nEmail: buyer@example.com\nRequired quantity: 10 kg\n\nOud oils, monthly.");
  assert.doesNotMatch(composeWholesaleEnquiry(ok), /Email:/, "no empty lines for an empty email");
  const form = read("src/components/wholesale/WholesaleEnquiryForm.tsx");
  assert.match(form, /^"use client";/);
  assert.match(form, /Submit Wholesale Enquiry/);
  assert.match(form, /window\.open\(whatsappHref\(composeWholesaleEnquiry\(values\)\), "_blank", "noopener,noreferrer"\)/, "the enquiry goes to WhatsApp");
  assert.doesNotMatch(form, /fetch\(|\/api\//, "nothing is posted to the site (no endpoint exists yet)");
  assert.match(form, />\s*Your enquiry will open in WhatsApp for you to send\.\s*</, "one short helper line");
  assert.doesNotMatch(form, /not set up yet|nothing is sent|backend/i, "no long disclaimer");
  assert.doesNotMatch(form, /[Tt]hank you|has been (sent|received|submitted)/, "no pretend success");
  assert.match(form, /Press send in WhatsApp/);
  console.log("   ✓ validation, composed message, WhatsApp delivery, no fake success");
}

console.log("All Fragrance Oils Wholesale tests passed.");
