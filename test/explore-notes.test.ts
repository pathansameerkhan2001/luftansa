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
  assert.match(section, /loading=\{eager \? "eager" : "lazy"\}\s+decoding="async"/, "lazy off-screen, async decoding");
  assert.match(section, /maxImageWidth=\{640\} eager=\{i < 5\}/, "carousel: ≤640px files; the five cards in view load with the page");
  assert.doesNotMatch(section, /next\/image|fetchPriority/, "no unresized loader path, no priority overrides (hero keeps precedence)");
  assert.doesNotMatch(section, /object-cover|scale-\[1\.0/, "never cropped, no zoom that crops");
  assert.match(section, /aspect-square/, "square frame for square compositions: no stretching, no bands");
  assert.doesNotMatch(section, /\{description\}/, "no description on the cards");
  assert.match(section, /Explore Collection/);
  assert.match(section, /<LoopCarousel label="Fragrance note collections" controlNoun="collections" slideClassName=\{SLIDE\}>/);
  assert.match(read("src/app/notes/page.tsx"), /<ExploreByNotes headingLevel="h1" layout="grid" \/>/);
  console.log("   ✓ contain in a square frame, no descriptions, CTA kept; /notes keeps a grid");
}

console.log("4. Carousel: seamless, moved only by the visitor, accessible...");
{
  const loop = read("src/components/collection/LoopCarousel.tsx");
  assert.match(loop, /\{slides\(0\)\}\s*\{slides\(1\)\}/, "two copies: seamless wrap");
  assert.match(loop, /aria-hidden=\{copy === 1 \? true : undefined\}\s*inert=\{copy === 1\}/, "the copy is hidden from assistive tech and the keyboard");
  assert.doesNotMatch(loop, /speed \* dt|speed = \d+/, "never moves by itself (no automatic drift)");
  assert.match(loop, /if \(st\.tween\) frame = requestAnimationFrame\(tick\)/, "the frame loop runs only during an arrow glide");
  assert.doesNotMatch(loop, /data-carousel-pause|userPaused|aria-pressed/, "no Pause/Play button");
  assert.match(loop, /img\[loading="lazy"\][\s\S]*img\.loading = "eager"/, "requests every slide image as the carousel approaches");
  assert.match(loop, /translate3d/, "GPU transform, no scroll rounding");
  assert.match(loop, /overflow-x-clip/, "focus can never scroll the window");
  assert.match(loop, /touch-pan-y/, "vertical page scrolling stays native on touch");
  assert.match(loop, /Previous \$\{controlNoun\}/);
  console.log("   ✓ two-copy loop, no automatic movement, no Pause button needed, preload on approach, transform, touch-safe");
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
