import assert from "node:assert/strict";
import { existsSync, readFileSync, statSync } from "node:fs";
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
    assert.equal(c.image.src, `/images/notes/${c.slug}.webp`, `${c.slug}: its own image`);
    const f = file(`public${c.image.src}`);
    assert.ok(existsSync(f), `${c.slug}: image file exists`);
    assert.ok(statSync(f).size < 130 * 1024, `${c.slug}: optimised (<130 KB)`);
    assert.ok(c.image.alt.length > 20, `${c.slug}: descriptive alt text`);
  }
  console.log("   ✓ citrus, woody, floral, oud, spicy, fruity; optimised WebP in /public; alt text");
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
  assert.match(section, /className="object-contain"/, "object-fit: contain");
  assert.doesNotMatch(section, /object-cover|scale-\[1\.0/, "never cropped, no zoom that crops");
  assert.match(section, /aspect-square/, "square frame for square compositions: no stretching, no bands");
  assert.doesNotMatch(section, /\{description\}/, "no description on the cards");
  assert.match(section, /Explore Collection/);
  assert.match(section, /<LoopCarousel label="Fragrance note collections" controlNoun="collections" slideClassName=\{SLIDE\}>/);
  assert.match(read("src/app/notes/page.tsx"), /<ExploreByNotes headingLevel="h1" layout="grid" \/>/);
  console.log("   ✓ contain in a square frame, no descriptions, CTA kept; /notes keeps a grid");
}

console.log("4. Moving carousel: seamless, slow, pausable, accessible...");
{
  const loop = read("src/components/collection/LoopCarousel.tsx");
  assert.match(loop, /\{slides\(0\)\}\s*\{slides\(1\)\}/, "two copies: seamless wrap");
  assert.match(loop, /aria-hidden=\{copy === 1 \? true : undefined\}\s*inert=\{copy === 1\}/, "the copy is hidden from assistive tech and the keyboard");
  assert.match(loop, /speed = 30/, "slow by default (30 px/s)");
  assert.match(loop, /!st\.reduced && !st\.userPaused && !st\.hover && !st\.focus && !st\.drag && st\.visible/, "pauses on hover, focus, drag, Pause, off screen, reduced motion");
  assert.match(loop, /aria-pressed=\{userPaused\}/, "visible Pause/Play control (WCAG 2.2.2)");
  assert.match(loop, /translate3d/, "GPU transform, no scroll rounding");
  assert.match(loop, /overflow-x-clip/, "focus can never scroll the window");
  assert.match(loop, /touch-pan-y/, "vertical page scrolling stays native on touch");
  assert.match(loop, /Previous \$\{controlNoun\}/);
  console.log("   ✓ two-copy loop, 30 px/s, all pause conditions, Pause button, transform, touch-safe");
}

console.log("5. Homepage position and the collection panels' carousel...");
{
  const home = read("src/app/page.tsx");
  const order = ["<HeroSection />", "<HomeBenefits />", "<HomeCollections />", "<ExploreByNotes />", "<BestSellers />", "<InstagramReels />", "<BrandStory />", "<FaqSection />"].map((t) => home.indexOf(t));
  assert.ok(order.every((i, k) => i > 0 && (k === 0 || i > order[k - 1])), "homepage order unchanged");
  assert.equal(home.split("<ExploreByNotes").length - 1, 1, "no duplicate section");
  const carousel = read("src/components/collection/ProductCarousel.tsx");
  assert.match(carousel, /export function ProductCarousel\(\{ label, children \}: ProductCarouselProps\)/, "panels' carousel back to its original API");
  assert.match(carousel, /Math\.ceil\(max \/ step - 0\.02\) \+ 1/, "a partial last step is reachable");
  console.log("   ✓ order unchanged; panels' carousel unchanged apart from the last-step fix");
}

console.log("All Explore by Notes tests passed.");
