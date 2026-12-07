/**
 * Stage 4: site footer. Every link leads to an existing page, contact details
 * and social profiles come only from confirmed configuration, and the markup
 * stays accessible (landmarks, labelled navigation, focus styles, new-tab
 * notices).
 */
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { CONTACT, SOCIAL_LINKS } from "@/data/store";
import { NAV_COLLECTIONS_DEFAULT, toCollectionsMenu } from "@/lib/cms/modules/nav-collections";
import { POLICY_KEYS, POLICY_LABEL, POLICY_ROUTE } from "@/lib/cms/modules/policy-pages";
import { ABOUT_ROUTE } from "@/lib/routes";
import { resolveInstagramProfileUrl } from "@/lib/storefront/social-links";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const FOOTER = readFileSync(path.join(ROOT, "src/components/footer/SiteFooter.tsx"), "utf8");

/** True when an App Router page serves this path (static segment, or a [param] segment). */
function routeExists(href: string): boolean {
  const clean = href.split(/[?#]/)[0];
  if (clean === "/") return existsSync(path.join(ROOT, "src/app/page.tsx"));
  let dir = path.join(ROOT, "src/app");
  for (const seg of clean.split("/").filter(Boolean)) {
    if (existsSync(path.join(dir, seg))) dir = path.join(dir, seg);
    else if (existsSync(path.join(dir, "[slug]"))) dir = path.join(dir, "[slug]");
    else return false;
  }
  return existsSync(path.join(dir, "page.tsx"));
}

console.log("--- Footer (stage 4) ---");

console.log("1. Every fixed footer link leads to an existing page...");
{
  const hrefs = [...FOOTER.matchAll(/href: "(\/[^"]*)"/g)].map((m) => m[1]);
  assert.ok(hrefs.length >= 8, "fixed Shop and Customer Care links found");
  for (const h of hrefs) assert.ok(routeExists(h), `footer link ${h} has a page`);
  assert.ok(ABOUT_ROUTE && routeExists(ABOUT_ROUTE), "About Us page exists");
  for (const required of ["/perfumes", "/attar", "/roll-on", "/collections/personality", "/notes", "/best-sellers", "/contact", "/faqs"]) {
    assert.ok(hrefs.includes(required), `${required} is linked`);
  }
  console.log(`   ✓ ${hrefs.length} fixed links, all served`);
}

console.log("2. Shop lists the Admin collections, without duplicates...");
{
  assert.match(FOOTER, /toCollectionsMenu\(resolveNavCollections\(r\)\)/, "collections come from Admin → Collections Menu");
  assert.match(FOOTER, /\.catch\(\(\) => toCollectionsMenu\(NAV_COLLECTIONS_DEFAULT\)\)/, "falls back to the default menu");
  const menu = toCollectionsMenu(NAV_COLLECTIONS_DEFAULT);
  assert.ok(menu && menu.items.length > 0);
  for (const item of menu.items) assert.ok(routeExists(item.href), `collection ${item.href} has a page`);
  assert.ok(menu.items.some((i) => i.href === "/roll-on"), "default Roll-On collection points at /roll-on (deduplicated)");
  assert.match(FOOTER, /shop\.filter\(\(l, i\) => shop\.findIndex\(\(o\) => o\.href === l\.href\) === i\)/, "one entry per destination");
  assert.match(FOOTER, /attar \? \[\{ label: "Attar", href: "\/attar" \}\] : \[\]/, "Attar only while an Attar product is active");
  console.log("   ✓ collections linked from the CMS, deduplicated");
}

console.log("3. Policies: the five policy pages, from the policy CMS...");
{
  assert.match(FOOTER, /livePolicyLinks\(\)/, "policy links from the policy CMS (deactivated pages left out)");
  assert.deepEqual([...POLICY_KEYS].sort(), ["cancellation", "privacy", "returns", "shipping", "terms"]);
  for (const k of POLICY_KEYS) assert.ok(routeExists(POLICY_ROUTE[k]), `${POLICY_LABEL[k]} → ${POLICY_ROUTE[k]} exists`);
  assert.doesNotMatch(FOOTER, /-policy"|terms-and-conditions/, "policy routes are not hard-coded in the footer");
  assert.match(FOOTER, /title="Policies"/);
  console.log("   ✓ Shipping, Cancellation & Refund, Return, Privacy and Terms pages");
}

console.log("4. Contact details and social links come only from configuration...");
{
  assert.doesNotMatch(FOOTER, new RegExp(CONTACT.email.replace(/[.@]/g, "\\$&")), "email not hard-coded");
  assert.doesNotMatch(FOOTER, /80747|918074790546/, "phone not hard-coded");
  assert.match(FOOTER, /CONTACT\.email/);
  assert.match(FOOTER, /telHref/);
  assert.match(FOOTER, /whatsappHref\(\)/);
  assert.match(FOOTER, /CONTACT\.addressLines/);
  // Instagram: configured profile only (store.ts holds the confirmed one), never hard-coded in the footer.
  assert.doesNotMatch(FOOTER, /instagram\.com|facebook\.com|youtube\.com/i, "no hard-coded social URLs");
  assert.equal(SOCIAL_LINKS.instagram, "https://www.instagram.com/luftansa_fragrances/", "the profile Luftansa confirmed");
  assert.equal(resolveInstagramProfileUrl(SOCIAL_LINKS.instagram, null), "https://www.instagram.com/luftansa_fragrances/");
  assert.match(FOOTER, /resolveInstagramProfileUrl\(SOCIAL_LINKS\.instagram, reelsSection\)/);
  assert.equal(resolveInstagramProfileUrl(undefined, null), undefined, "nothing configured → no Instagram link");
  assert.equal(resolveInstagramProfileUrl(undefined, { source: "fallback", items: [] }), undefined, "defaults never produce a link");
  assert.equal(
    resolveInstagramProfileUrl(undefined, { source: "cms", items: [{ payload: { heading: "Reels", instagramProfileUrl: "https://www.instagram.com/example_store/" } }] }),
    "https://www.instagram.com/example_store/",
    "profile saved in Admin → Instagram Reels is used",
  );
  assert.equal(resolveInstagramProfileUrl("https://evil.example/x", null), undefined, "invalid configured URL is ignored");
  assert.equal(SOCIAL_LINKS.facebook, undefined);
  console.log("   ✓ contact from CONTACT; Instagram only when configured");
}

console.log("5. Brand and copyright...");
{
  assert.match(FOOTER, /getAssetUrl\(LOGO\.key\)/, "official logo asset");
  assert.match(FOOTER, /\{STORE_NAME\}<\/span>/, "brand name shown beside the logo");
  assert.match(FOOTER, /aria-label=\{`\$\{STORE_NAME\} — home`\}/, "logo link named");
  assert.match(FOOTER, /const year = new Date\(\)\.getFullYear\(\);/);
  assert.match(FOOTER, /© \{year\} \{STORE_NAME\}\. All rights reserved\./);
  console.log("   ✓ logo, brand name, copyright with the current year");
}

console.log("6. Accessibility...");
{
  assert.match(FOOTER, /<footer /, "contentinfo landmark");
  assert.match(FOOTER, /<nav aria-labelledby=\{id\}/, "each link group is a navigation labelled by its heading");
  assert.match(FOOTER, /<address /, "contact details in <address>");
  // Every new-tab link says so to screen-reader users and drops the opener.
  const blanks = [...FOOTER.matchAll(/<a\b[^>]*target="_blank"[^>]*>/g)].map((m) => m[0]);
  assert.ok(blanks.length >= 3);
  for (const a of blanks) assert.match(a, /rel="noopener noreferrer"/);
  assert.equal((FOOTER.match(/opens in a new tab|opens Google Maps in a new tab/g) ?? []).length, blanks.length, "every new-tab link announces it (social icons: in their tooltip)");
  // Follow Us: the real Instagram and WhatsApp marks, named exactly "Instagram" and "WhatsApp".
  assert.match(FOOTER, /<FooterHeading id="footer-follow-heading">Follow Us<\/FooterHeading>/);
  assert.match(FOOTER, /label: "Instagram", href: instagram, icon: <InstagramIcon /);
  assert.match(FOOTER, /label: "WhatsApp", href: whatsappHref\(\), icon: <WhatsAppIcon className="[^"]*text-\[#25D366\]"/, "WhatsApp mark in WhatsApp green, store number");
  assert.match(FOOTER, /aria-label=\{i\.label\}/);
  assert.doesNotMatch(FOOTER, /MessageCircle|InstagramGlyph/, "no generic chat or camera icons");
  assert.match(FOOTER, /focus-visible:outline-2/, "visible keyboard focus");
  assert.match(FOOTER, /min-h-10/, "40px link rows");
  assert.match(FOOTER, /size-11/, "44px social buttons");
  assert.match(FOOTER, /\[overflow-wrap:anywhere\]/, "long email wraps at 320px instead of overflowing");
  assert.doesNotMatch(FOOTER, /hover:text-brand-gold/, "light gold is not used as text colour (contrast)");
  console.log("   ✓ landmarks, labels, focus styles, new-tab notices");
}

console.log("✓ Footer tests passed");
