import assert from "node:assert/strict";
import { readFileSync, statSync } from "node:fs";
import { NOTE_CATEGORIES } from "@/data/note-categories";
import { NOTE_FAMILY_WORDS, inNoteFamily, selectNoteFamily } from "@/lib/storefront/collection-pages";

const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const file = (p: string) => new URL(`../${p}`, import.meta.url);

console.log("--- Testing Explore by Notes (six collections, moving carousel) ---");

console.log("1. Six collections: Patchouli replaced by Fruity, Luftansa's own images...");
{
  assert.deepEqual(
    NOTE_CATEGORIES.map((c) => [c.slug, c.label.toUpperCase(), c.title]),
    [
      ["citrus", "CITRUS NOTES", "Citrus Collection"],
      ["woody", "WOODY NOTES", "Woody Collection"],
      ["floral", "FLORAL NOTES", "Floral Collection"],
      ["oud", "OUD NOTES", "Oud Collection"],
      ["spicy", "SPICY NOTES", "Spicy Collection"],
      ["fruity", "FRUITY NOTES", "Fruity Collection"],
    ],
  );
  assert.ok(!NOTE_CATEGORIES.some((c) => /patchouli/i.test(`${c.slug} ${c.label} ${c.title}`)), "no Patchouli collection");
  for (const c of NOTE_CATEGORIES) {
    assert.equal(c.href, `/notes/${c.slug}`, `${c.slug}: Explore Collection has a page`);
    // Real responsive variants: distinct, existing, valid files of exactly that width.
    const variants = c.image.variants ?? [];
    assert.deepEqual(variants.map((v) => v.width), [320, 480, 640, 800, 960], `${c.slug}: 320–960 variants`);
    for (const v of variants) {
      assert.match(v.src, new RegExp(`^/images/notes/${c.slug}-[0-9a-f]{8}-${v.width}\.webp$`), `${c.slug}: content-hashed name`);
      const bytes = readFileSync(file(`public${v.src}`));
      assert.equal(bytes.toString("latin1", 0, 4) + bytes.toString("latin1", 8, 12), "RIFFWEBP", `${v.src}: WebP`);
      assert.equal(bytes.readUInt32LE(4) + 8, bytes.length, `${v.src}: complete file`);
    }
    assert.ok(statSync(file(`public${variants[0].src}`)).size < 25 * 1024, `${c.slug}: 320px variant is small`);
    assert.ok(c.image.alt.length > 20, `${c.slug}: descriptive alt text`);
  }
  assert.match(read("next.config.ts"), /source: "\/images\/notes\/:file",\s+headers: \[\{ key: "Cache-Control", value: "public, max-age=31536000, immutable" \}\]/, "hashed images cached for a year");
  console.log("   ✓ citrus, woody, floral, oud, spicy, fruity; hashed 320–960 WebP variants, immutable cache; alt text");
}

console.log("2. Family pages: fruity by confirmed notes; patchouli products stay woody...");
{
  const p = (slug: string, notes: string[]) => ({ slug, name: slug, collections: [], bestseller: false, keywords: [], notes: { top: notes.map((name) => ({ name })), heart: [], base: [] } });
  const products = [p("A", ["Pink Pepper"]), p("B", ["Black Currant", "Rose"]), p("C", ["Patchouli"]), p("D", ["Juicy Peach"]), p("E", ["Pineapple Leaf"]), p("F", ["Bergamot"])];
  assert.deepEqual(selectNoteFamily(products, "fruity").map((x) => x.slug), ["D", "E"]);
  assert.deepEqual(selectNoteFamily(products, "spicy").map((x) => x.slug), ["A"]);
  assert.ok(inNoteFamily(products[2], "woody"), "patchouli is still woody");
  assert.equal(inNoteFamily(products[5], "fruity"), false, "citrus fruits belong to citrus");
  assert.deepEqual(Object.keys(NOTE_FAMILY_WORDS), NOTE_CATEGORIES.map((c) => c.slug), "a word list for every collection, none for removed ones");
  assert.doesNotMatch(read("src/app/notes/page.tsx"), /patchouli/i);
  console.log("   ✓ fruity family; patchouli notes still listed under woody");
}

console.log("3. Cards: whole image, no description, title + Explore Collection...");
{
  const section = read("src/components/notes/ExploreByNotes.tsx");
  assert.match(section, /className="absolute inset-0 size-full object-contain"/, "object-fit: contain");
  assert.match(section, /width=\{largest\?\.width \?\? 640\}\s+height=\{largest\?\.width \?\? 640\}/, "intrinsic size reserved (no layout shift)");
  assert.match(section, /loading="lazy"\s+decoding="async"/, "always lazy (far below the fold), async decoding");
  assert.match(section, /maxImageWidth=\{640\} \/>/, "carousel: ≤640px files");
  assert.doesNotMatch(section, /loading=\{eager|"eager"|eager=\{/, "Stage 7: no note image is eager (eager ones were preloaded with the page, ahead of the hero)");
  assert.doesNotMatch(section, /next\/image|fetchPriority/, "no unresized loader path, no priority overrides (hero keeps precedence)");
  assert.doesNotMatch(section, /object-cover|scale-\[1\.0/, "never cropped, no zoom that crops");
  assert.match(section, /aspect-square/, "square frame for square compositions: no stretching, no bands");
  assert.doesNotMatch(section, /\{description\}/, "no description on the cards");
  assert.match(section, /Explore Collection/);
  assert.match(section, /<LoopCarousel label="Fragrance note collections" controlNoun="collections" slideClassName=\{SLIDE\} driftSpeed=\{NOTES_DRIFT_SPEED\}>/);
  assert.match(section, /export const NOTES_DRIFT_SPEED = 30;/, "calm autoplay: a slow continuous drift (30 px/s)");
  assert.match(read("src/app/notes/page.tsx"), /<ExploreByNotes headingLevel="h1" layout="grid" \/>/);
  console.log("   ✓ contain in a square frame, no descriptions, CTA kept; /notes keeps a grid");
}

console.log("4. Carousel: seamless, opt-in autoplay that yields to the visitor, accessible...");
{
  const loop = read("src/components/collection/LoopCarousel.tsx");
  assert.match(loop, /\{slides\(0\)\}\s*\{slides\(1\)\}/, "two copies: seamless wrap");
  assert.match(loop, /aria-hidden=\{copy === 1 \? true : undefined\}\s*inert=\{copy === 1\}/, "the copy is hidden from assistive tech and the keyboard");
  // Continuous drift (requested after Stage 7): eased in and out, the frame loop stops when nothing moves.
  assert.match(loop, /st\.offset = wrap\(st\.offset \+ \(st\.velocity \* dt\) \/ 1000\);/, "continuous drift, wrapped seamlessly");
  assert.match(loop, /st\.velocity \+= \(target - st\.velocity\) \* \(1 - Math\.exp\(-dt \/ DRIFT_EASE_MS\)\);/, "eases in and out (no abrupt start or stop)");
  assert.match(loop, /Math\.min\(64, now - st\.lastFrame\)/, "never jumps after a hidden tab or a long frame");
  assert.match(loop, /if \(st\.tween \|\| st\.driftTarget > 0 \|\| st\.velocity > 0\) frame = requestAnimationFrame\(tick\);/, "the frame loop runs only while something moves or may move");
  // Autoplay is opt-in and yields to the visitor (Stage 6, approved).
  assert.match(loop, /driftSpeed\?: number;/, "autoplay only when a carousel asks for it");
  assert.match(loop, /const autoplaying = Boolean\(driftSpeed\) && !reducedMotion && !userPaused && !hovering && !focusWithin && inView && pageVisible;/, "pauses for reduced motion, Pause, hover, focus, off-screen and hidden tab");
  assert.match(loop, /s\.current\.driftTarget = autoplaying && driftSpeed \? driftSpeed : 0;/, "pausing eases the drift to a stop");
  assert.match(loop, /\} else if \(st\.drag \|\| now < st\.wheelUntil \|\| now < st\.resumeAt\) \{\s+st\.velocity = 0;/, "never fights a drag, swipe or trackpad scroll, and waits after one");
  assert.equal(loop.split("st.resumeAt = performance.now() + RESUME_AFTER_MS").length - 1, 3, "arrows, drag/swipe and trackpad all hold the drift briefly");
  assert.match(loop, /dir === 1 \? Math\.floor\(at \+ 0\.02\) \+ 1 : Math\.ceil\(at - 0\.02\) - 1/, "arrows from a mid-card drift position: never a backwards or double step");
  // Stage 7 root cause: a clicked or tapped arrow keeps focus, and any focus used to pause autoplay for good.
  assert.match(loop, /const keyboard = \(e\.target as HTMLElement\)\.matches\(":focus-visible"\);\s+setFocusWithin\(keyboard\);/, "only keyboard focus pauses autoplay");
  assert.match(loop, /region\.addEventListener\("wheel", onWheel, \{ passive: false \}\)/, "trackpad sideways scrolling moves the cards");
  assert.match(loop, /region\.removeEventListener\("wheel", onWheel\);\s+window\.clearTimeout\(settle\);/, "wheel listener and its timer are cleaned up");
  assert.match(loop, /e\.key !== "ArrowRight" && e\.key !== "ArrowLeft"/, "arrow keys move it");
  assert.match(loop, /slides\[\(slides\.indexOf\(slide\) \+ dir \+ slides\.length\) % slides\.length\][\s\S]*target\.focus\(\)/, "on a card, focus follows to the next/previous card (never left on a hidden card)");
  assert.match(loop, /Pause \$\{controlNoun\} slideshow[\s\S]*data-carousel-toggle/, "Pause/Play button (WCAG 2.2.2)");
  assert.match(loop, /motion-reduce:hidden/, "no Pause button when nothing moves (reduced motion), without a layout change");
  assert.match(loop, /img\[loading="lazy"\][\s\S]*img\.loading = "eager"/, "requests every slide image as the carousel approaches");
  assert.match(loop, /isIntersecting && warm\(\), \{ rootMargin: "150% 0px" \}/, "…within ~1.5 screens");
  assert.doesNotMatch(loop, /requestIdleCallback|addEventListener\("load"/, "Stage 7: no longer downloads every slide image after each page load");
  assert.match(loop, /translate3d/, "GPU transform, no scroll rounding");
  assert.match(loop, /overflow-x-clip/, "focus can never scroll the window");
  assert.match(loop, /touch-pan-y/, "vertical page scrolling stays native on touch");
  assert.match(loop, /Previous \$\{controlNoun\}/);
  console.log("   ✓ two-copy loop, opt-in autoplay with Pause, preload on approach, transform, touch-safe");
}

console.log("5. Homepage position and the collection panels' carousel...");
{
  const home = read("src/app/page.tsx");
  const order = ["<HeroSection />", "<HomeBenefits />", "<HomeCollections />", "<ExploreByNotes />", "<BestSellers />", "<BrandStory />", "<InstagramReels />", "<FaqSection />"].map((t) => home.indexOf(t));
  assert.ok(order.every((i, k) => i > 0 && (k === 0 || i > order[k - 1])), "homepage order unchanged");
  assert.equal(home.split("<ExploreByNotes").length - 1, 1, "no duplicate section");
  const carousel = read("src/components/collection/ProductCarousel.tsx");
  assert.match(carousel, /export function ProductCarousel\(\{ label, children \}: ProductCarouselProps\)/, "panels' carousel back to its original API");
  assert.match(carousel, /Math\.ceil\(max \/ step - 0\.02\) \+ 1/, "a partial last step is reachable");
  console.log("   ✓ order unchanged; panels' carousel unchanged apart from the last-step fix");
}

console.log("All Explore by Notes tests passed.");
