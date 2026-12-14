import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PRODUCT_MAIN_PHOTO_SIZES } from "@/components/product/gallery-sizes";
import { decideFit, FIT_PRESETS } from "@/lib/storefront/image-fit";

const read = (p: string) => readFileSync(new URL(`../src/${p}`, import.meta.url), "utf8");

/** Our Solution text as supplied by Luftansa. */
const SOLUTION_COPY = "Making the most unique blends using the finest ingredients available on earth.";

console.log("--- Testing Problems / Solution section and gallery photo fit ---");

console.log("1. Problems / Solution: copy, placement, no unverified claims...");
{
  const src = read("components/product/ProblemSolution.tsx");
  for (const text of [
    "Your",
    "Problems",
    "Hard to find the right one",
    "You want a fragrance that truly feels like you, without the guesswork.",
    "Ordinary fragrances",
    "You want a scent that feels distinctive, not forgettable.",
    "One scent doesn't fit every moment",
    "You need fragrances that match your mood, style and occasion.",
    "Solution",
    SOLUTION_COPY,
  ]) {
    assert.ok(src.includes(text), `copy: ${text}`);
  }
  // Visible strings only (comments excluded): no longevity / concentration / ingredient / quality / competitor claims.
  const code = src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
  // The Our Solution sentence is brand copy supplied and approved by Luftansa, so it is excluded from this scan.
  const copy = [...code.matchAll(/(?:title|body): "([^"]+)"/g), ...code.matchAll(/>\s*([A-Z][^<>{}]+?)\s*</g)]
    .map((m) => m[1])
    .filter((t) => t !== SOLUTION_COPY)
    .join(" | ");
  assert.ok(!/fades?\b|throughout the day|all[- ]day|stays? with you|\d|hours?\b|long[- ]lasting|longevity|oil|concentrat|ingredient|premium|quality|lab|certif|clone|cheap|sanitizer|IFRA|vegan|competitor/i.test(copy), `no claims: ${copy}`);
  const page = read("app/products/[slug]/page.tsx");
  assert.match(page, /<ProblemSolution name=\{data\.name\} image=\{data\.images\[0\]\} \/>/);
  assert.ok(page.indexOf("<TrustTagsSection") < page.indexOf("<ProblemSolution") && page.indexOf("<ProblemSolution") < page.indexOf("<FragranceRitual"), "below the product content and trust tags");
  console.log("   ✓ suggested copy, below the trust tags, no claims");
}

console.log("2. Problems / Solution visual: the product's own photo, whole, reusing the gallery file...");
{
  const src = read("components/product/ProblemSolution.tsx");
  assert.match(src, /sizes=\{PRODUCT_MAIN_PHOTO_SIZES\}/, "same sizes as the gallery → same /media URL");
  assert.ok(!/quality=/.test(src), "default quality, like the gallery");
  assert.match(src, /loading="lazy"/);
  assert.match(src, /className="object-contain"/, "cap and base never cropped");
  assert.match(src, /relative aspect-square/, "space reserved: no layout shift");
  assert.match(src, /PerfumeBottleIcon/, "placeholder when a product has no photo");
  assert.ok(!/unsplash|pexels|pixabay|https?:\/\//i.test(src), "no stock photography");
  assert.match(read("components/product/ProductGallery.tsx"), /sizes=\{PRODUCT_MAIN_PHOTO_SIZES\}/);
  assert.equal(PRODUCT_MAIN_PHOTO_SIZES, "(min-width: 1024px) 660px, (min-width: 640px) 600px, calc(100vw - 2rem)");
  console.log("   ✓ actual product photo, contain, lazy, shared sizes, placeholder fallback");
}

console.log("3. Gallery frame and fit: square, whole bottle, no needless cropping...");
{
  const gallery = read("components/product/ProductGallery.tsx");
  assert.match(gallery, /const FRAME = "aspect-square";/);
  assert.ok(!/aspect-\[4\/5\]/.test(gallery), "no 4:5 frame that crops square photos");
  assert.match(gallery, /lg:max-w-\[calc\(100svh-7rem\)\]/, "never taller than the screen, stays square");
  assert.match(gallery, /<ZoomViewer/, "zoom viewer kept");
  // Secondary photos are not fetched on the first load (only after the shopper engages).
  assert.match(gallery, /i === 0 \|\| i === active \|\| engaged \?/);
  assert.match(gallery, /onPointerEnter=\{engage\} onTouchStart=\{engage\} onFocusCapture=\{engage\}/);
  assert.match(gallery, /setActive\(next\);\s*setEngaged\(true\);/, "arrows and thumbnails load the photo they show");
  const opts = FIT_PRESETS.gallery;
  // Square photo (the product photography) in the square frame: fills it, nothing trimmed.
  assert.equal(decideFit({ ratio: 1 }, 1, opts).mode, "cover");
  // Portrait 4:5 photo in a square frame: shown whole rather than losing 20% (cap/base).
  assert.equal(decideFit({ ratio: 0.8 }, 1, opts).mode, "contain");
  // Landscape 3:2 photo: shown whole.
  assert.equal(decideFit({ ratio: 1.5 }, 1, opts).mode, "contain");
  // Almost square (≤6% trim): fills.
  assert.equal(decideFit({ ratio: 0.96 }, 1, opts).mode, "cover");
  // A bottle on a plain background: zoomed to fill 84% of the frame, centred, only background trimmed.
  const iso = decideFit({ ratio: 1, plain: true, transparent: false, background: [255, 255, 255], bbox: { x: 0.35, y: 0.1, w: 0.3, h: 0.6 } }, 1, opts);
  assert.equal(iso.mode, "isolated");
  assert.ok(iso.zoom > 1 && iso.zoom <= opts.maxZoom);
  assert.ok(0.6 * iso.zoom <= 1, "whole bottle height stays inside the frame");
  // Cards elsewhere on the site are unchanged.
  assert.equal(FIT_PRESETS.card.coverTolerance, 0.25);
  console.log("   ✓ square frame, cover only when ≤6% is trimmed, contain otherwise, isolated bottles centred");
}

console.log("All Problems / Solution and gallery fit tests passed.");
