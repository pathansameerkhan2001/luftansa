import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { CONTACT, SOCIAL_LINKS, whatsappHref } from "@/data/store";
import { scaleSizes } from "@/lib/storefront/image-fit";
import { fragranceAssistanceMessage, resolveInstagramProfileUrl } from "@/lib/storefront/social-links";

const read = (p: string) => readFileSync(new URL(`../src/${p}`, import.meta.url), "utf8");

console.log("--- Testing product page enhancements (ritual section, social panel, images) ---");

console.log("1. Instagram link: only a confirmed profile, never invented...");
{
  const profile = "https://www.instagram.com/luftansa.example/";
  const cms = (payload: unknown) => ({ source: "cms" as const, items: [{ payload }] });
  // Nothing configured anywhere → no Instagram button.
  assert.equal(resolveInstagramProfileUrl(undefined, null), undefined);
  assert.equal(resolveInstagramProfileUrl(undefined, { source: "fallback", items: [{ payload: { heading: "x", instagramProfileUrl: profile } }] }), undefined, "built-in defaults are never used");
  assert.equal(resolveInstagramProfileUrl(undefined, { source: "cms", items: [] }), undefined, "deactivated section");
  assert.equal(resolveInstagramProfileUrl(undefined, cms({ heading: "Reels" })), undefined, "section saved without a profile");
  // The profile saved in Admin → Instagram Reels.
  assert.equal(resolveInstagramProfileUrl(undefined, cms({ heading: "Reels", instagramProfileUrl: profile })), profile);
  // Invalid stored values are ignored.
  assert.equal(resolveInstagramProfileUrl(undefined, cms({ heading: "Reels", instagramProfileUrl: "https://evil.example/luftansa" })), undefined);
  assert.equal(resolveInstagramProfileUrl(undefined, cms({ heading: "Reels", instagramProfileUrl: "https://www.instagram.com/reel/ABCDE12345/" })), undefined, "a Reel is not a profile");
  // store.ts takes precedence when set; an invalid one falls through.
  assert.equal(resolveInstagramProfileUrl("https://instagram.com/other/", cms({ heading: "Reels", instagramProfileUrl: profile })), "https://instagram.com/other/");
  assert.equal(resolveInstagramProfileUrl("javascript:alert(1)", cms({ heading: "Reels", instagramProfileUrl: profile })), profile);
  // The profile Luftansa confirmed (December 2026).
  assert.equal(SOCIAL_LINKS.instagram, "https://www.instagram.com/luftansa_fragrances/");
  console.log("   ✓ store.ts or the admin-saved profile only; invalid, default and Reel links rejected");
}

console.log("2. WhatsApp: the confirmed store number with a fragrance-help message...");
{
  const msg = fragranceAssistanceMessage("Black Velvet Roll-On");
  assert.match(msg, /Black Velvet Roll-On/);
  const href = whatsappHref(msg);
  assert.ok(href.startsWith(`https://wa.me/${CONTACT.phoneDigits}?text=`));
  assert.equal(new URL(href).searchParams.get("text"), msg);
  const page = read("app/products/[slug]/page.tsx");
  assert.match(page, /whatsappHref\(fragranceAssistanceMessage\(data\.name\)\)/);
  // No hard-coded social URLs or phone numbers in the new components.
  for (const f of ["components/product/SocialAssist.tsx", "components/product/FragranceRitual.tsx", "lib/storefront/social-links.ts"]) {
    const src = read(f);
    assert.ok(!/["'`]https?:\/\/(wa\.me|(www\.)?instagram\.com)/i.test(src), `${f}: no hard-coded social URLs`);
    assert.ok(!src.replace(/\s/g, "").includes(CONTACT.phoneDigits.slice(2)), `${f}: no hard-coded phone number`);
  }
  console.log("   ✓ wa.me link built from CONTACT; no hard-coded URLs or numbers");
}

console.log("3. Social panel: never floats over content on smaller screens; accessible...");
{
  const src = read("components/product/SocialAssist.tsx");
  // Fixed panel only from 1400px (wide gutter); hidden below.
  assert.match(src, /fixed top-1\/2 right-4 z-20 hidden -translate-y-1\/2 min-\[1400px\]:block/);
  assert.match(src, /aria-label="Fragrance assistance and social links"/);
  assert.match(src, /\(opens in a new tab\)/);
  assert.match(src, /rel="noopener noreferrer"/);
  assert.match(src, /focus-visible:outline/);
  assert.match(src, /group-focus-within:opacity-100/, "tooltip also shows on keyboard focus");
  assert.match(src, /motion-reduce:/);
  // Below the sticky mobile purchase bar (z-30), header menu (z-40/50).
  assert.ok(!/z-(30|40|50)\b/.test(src));
  const page = read("app/products/[slug]/page.tsx");
  assert.match(page, /<FragranceRitual links=\{socialLinks\} \/>/);
  assert.match(page, /<SocialPanel \{\.\.\.socialLinks\} \/>/);
  assert.ok(page.indexOf("<TrustTagsSection") < page.indexOf("<FragranceRitual") && page.indexOf("<FragranceRitual") < page.indexOf("<RelatedFragrances"), "section sits below the trust tags");
  console.log("   ✓ wide-screen-only fixed panel, inline links elsewhere, labels, focus and reduced motion");
}

console.log("4. Ritual section and trust tags: no unsubstantiated claims or certification marks...");
{
  const ritual = read("components/product/FragranceRitual.tsx");
  // Visible copy: the title/body strings and JSX text (class names and comments excluded).
  const copy = [...ritual.matchAll(/(?:title|body): "([^"]+)"/g), ...ritual.matchAll(/>\s*([A-Z][^<>{}]+?)\s*</g)].map((m) => m[1]).join(" | ");
  assert.match(copy, /Pulse Points/);
  assert.match(copy, /The Art of Wearing Fragrance/);
  assert.ok(!/\d|certif|lab[- ]tested|IFRA|vegan|cruelty|longevity|long[- ]lasting|hours|premium oil|base note ratio/i.test(copy), `no claims in visible copy: ${copy}`);
  assert.ok(!/<img|next\/image/.test(ritual), "icons only: no image weight");
  const tags = read("components/product/TrustTags.tsx");
  assert.ok(!/leaping|bunny|peta|certif/i.test(tags), "no certification mark");
  assert.match(tags, /vegan: Rabbit/, "generic line-art rabbit icon, not a certification logo");
  console.log("   ✓ general guidance only; rabbit icon is not a certification mark");
}

console.log("5. Images: LCP photo prioritised, right-sized, no Vercel optimizer...");
{
  const gallery = read("components/product/ProductGallery.tsx");
  assert.match(gallery, /fetchPriority=\{i === 0 \? "high" : undefined\}/);
  assert.match(gallery, /priority=\{i === 0\}/);
  assert.match(gallery, /sizes=\{PRODUCT_MAIN_PHOTO_SIZES\}/);
  assert.match(read("components/product/gallery-sizes.ts"), /PRODUCT_MAIN_PHOTO_SIZES = "\(min-width: 1024px\) 660px, \(min-width: 640px\) 600px, calc\(100vw - 2rem\)"/);
  assert.match(read("components/product/ProductPhoto.tsx"), /fetchPriority=\{fetchPriority\}/);
  assert.match(read("components/product/FragranceNoteCircles.tsx"), /loading="lazy"/);
  assert.ok(!/unoptimized|_next\/image/.test(gallery));
  const config = readFileSync(new URL("../next.config.ts", import.meta.url), "utf8");
  assert.match(config, /loader: "custom"/);
  // Zoomed photos still ask for a sharper file with calc() widths.
  assert.equal(scaleSizes("(min-width: 640px) 600px, calc(100vw - 2rem)", 1.5), "(min-width: 640px) 900px, calc((100vw - 2rem) * 1.5)");
  assert.equal(scaleSizes("calc(100vw - 2rem)", 1), "calc(100vw - 2rem)");
  console.log("   ✓ fetchpriority=high on the first photo, accurate sizes, custom loader kept, calc() scaled");
}

console.log("All product page enhancement tests passed.");
