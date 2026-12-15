/**
 * Site-wide motion and runtime performance: scroll reveals, page fade, button
 * feedback, reduced motion, and work that stops once off screen.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (f: string) => readFileSync(new URL(`../${f}`, import.meta.url), "utf8");

console.log("--- Motion & performance ---");

console.log("1. No animation library; one small observer for scroll reveals...");
{
  const pkg = JSON.parse(read("package.json"));
  for (const dep of ["framer-motion", "motion", "gsap", "aos"]) assert.equal(pkg.dependencies?.[dep], undefined, `${dep} not added`);
  const observer = read("src/components/layout/RevealObserver.tsx");
  assert.match(observer, /^"use client";/);
  assert.match(observer, /prefers-reduced-motion: reduce\)"\)\.matches/, "off for reduced motion");
  assert.match(observer, /getBoundingClientRect\(\)\.top < window\.innerHeight\) return;/, "above-the-fold content is never hidden (hero / LCP untouched)");
  assert.match(observer, /io\.unobserve\(e\.target\)/, "each element is revealed once, then released");
  assert.match(observer, /new MutationObserver/, "pages opened by in-site navigation are armed too");
  assert.match(read("src/app/layout.tsx"), /<RevealObserver \/>/);
  const css = read("src/app/globals.css");
  assert.match(css, /html\[data-motion\] \[data-reveal-state="hidden"\] \{\s*opacity: 0;\s*transform: translate3d\(0, 20px, 0\);/, "opacity + transform only (no layout shift), and only once armed by JS");
  assert.match(css, /transition-delay: calc\(min\(var\(--i, 0\), 7\) \* 70ms\)/, "stagger capped");
  console.log("   ✓ CSS + IntersectionObserver; nothing hidden without JS or above the fold");
}

console.log("2. Sections and grids opt in by attribute (Server Components stay server-rendered)...");
{
  for (const [f, attr] of [
    ["src/components/collection/ProductGrid.tsx", "data-reveal-stagger"],
    ["src/components/collection/HomeCollections.tsx", "data-reveal-stagger"],
    ["src/components/story/BrandStory.tsx", "data-reveal-stagger"],
    ["src/components/notes/ExploreByNotes.tsx", "data-reveal"],
    ["src/components/bestsellers/BestSellers.tsx", "data-reveal"],
    ["src/components/reels/InstagramReels.tsx", "data-reveal"],
    ["src/components/faq/FaqSection.tsx", "data-reveal"],
    ["src/components/reviews/GoogleReviews.tsx", "data-reveal"],
    ["src/components/wholesale/WholesaleLanding.tsx", "data-reveal"],
  ] as const) {
    assert.ok(read(f).includes(attr), `${f}: ${attr}`);
  }
  for (const f of ["src/components/hero/HeroBanner.tsx", "src/components/hero/HeroSlides.tsx", "src/components/hero/HeroStage.tsx", "src/components/header/SiteHeader.tsx"]) {
    assert.doesNotMatch(read(f), /data-reveal/, `${f}: the hero and header are never animated in`);
  }
  console.log("   ✓ product grids, collections, story, notes, best sellers, reels, FAQs, reviews, wholesale");
}

console.log("3. Page transition: in-site navigation only, opacity only...");
{
  const t = read("src/app/template.tsx");
  assert.match(t, /if \(!firstPageShown\) \{\s*firstPageShown = true;\s*return;/, "the first page load is not animated");
  assert.match(t, /useLayoutEffect/, "set before paint (no flash)");
  const css = read("src/app/globals.css");
  assert.match(css, /@keyframes page-in \{\s*from \{\s*opacity: 0;\s*\}\s*\}/);
  assert.match(css, /animation: page-in 260ms var\(--ease-luxe\) backwards;/, "no forward fill: nothing stays layered afterwards");
  assert.match(css, /@media \(prefers-reduced-motion: reduce\) \{[\s\S]*\[data-page-enter\] \{\s*animation: none;/);
  assert.match(read("src/app/layout.tsx"), /<html lang="en" data-scroll-behavior="smooth">/, "smooth in-page scrolling; route changes jump to the top");
  console.log("   ✓ fade between pages; smooth anchors; reduced motion respected");
}

console.log("4. Buttons: press feedback and keyboard focus everywhere...");
{
  const css = read("src/app/globals.css");
  assert.match(css, /@layer base \{[\s\S]*button:not\(\[aria-expanded\], \[role="tab"\], \[role="switch"\], \[data-no-press\]\)[\s\S]*a\[class~="rounded-full"\][\s\S]*:not\(:disabled, \[aria-disabled="true"\]\):active \{\s*scale: 0\.97;/, "slight press; disclosure toggles and disabled buttons excluded");
  assert.match(css, /:where\(a, button, input, select, textarea, summary, \[tabindex\]\):focus-visible \{\s*outline: 2px solid #8c6d37;/, "default visible focus ring");
  assert.match(read("src/app/admin/login/page.tsx"), /active:scale-\[0\.98\]/, "admin sign-in");
  console.log("   ✓ base-layer defaults; components' own styles still win");
}

console.log("5. Work stops off screen...");
{
  const video = read("src/components/hero/HeroVideo.tsx");
  assert.match(video, /const shouldPlay = active && onScreen;/, "hero video pauses when scrolled past (and while its slide is not shown)");
  assert.match(video, /new IntersectionObserver/);
  const stage = read("src/components/hero/HeroStage.tsx");
  assert.match(stage, /const rotating = count > 1 && !hovering && !focusWithin && !reducedMotion && inView;/, "image hero rotation stops off screen");
  console.log("   ✓ hero video and rotation pause off screen");
}

console.log("6. Deferred rendering only below the fold...");
{
  for (const f of ["src/components/notes/ExploreByNotes.tsx", "src/components/bestsellers/BestSellers.tsx", "src/components/story/BrandStory.tsx", "src/components/reels/InstagramReels.tsx", "src/components/faq/FaqSection.tsx", "src/components/reviews/GoogleReviews.tsx", "src/components/footer/SiteFooter.tsx", "src/components/product/FragranceRitual.tsx", "src/components/product/RelatedFragrances.tsx", "src/components/product/TrustTags.tsx"]) {
    assert.match(read(f), /className=\{?[`"]cv-auto /, `${f}: cv-auto`);
  }
  for (const f of ["src/components/hero/HeroSection.tsx", "src/components/hero/HeroBanner.tsx", "src/components/collection/HomeCollections.tsx", "src/components/benefits/BenefitsStrip.tsx"]) {
    assert.doesNotMatch(read(f), /cv-auto/, `${f}: above the fold, rendered normally`);
  }
  console.log("   ✓ homepage sections after the collections, product extras and footer");
}

console.log("All motion & performance tests passed.");
