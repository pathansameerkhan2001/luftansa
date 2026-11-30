import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { NOTE_CATEGORIES } from "@/data/note-categories";
import { NOTE_FAMILY_WORDS, inNoteFamily, selectNoteFamily } from "@/lib/storefront/collection-pages";

const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");

console.log("--- Testing Explore by Notes (six collections, carousel) ---");

console.log("1. Six collections, in order, with the reference copy...");
{
  assert.deepEqual(
    NOTE_CATEGORIES.map((c) => [c.slug, c.label.toUpperCase(), c.title, c.description]),
    [
      ["citrus", "CITRUS NOTES", "Citrus Collection", "Fresh, vibrant and energizing scents."],
      ["woody", "WOODY NOTES", "Woody Collection", "Warm, rich and earthy fragrances."],
      ["floral", "FLORAL NOTES", "Floral Collection", "Elegant, soft and timeless fragrances."],
      ["oud", "OUD NOTES", "Oud Collection", "Deep, luxurious and long-lasting scents."],
      ["spicy", "SPICY NOTES", "Spicy Collection", "Bold, warm and captivating fragrances."],
      ["patchouli", "PATCHOULI NOTES", "Patchouli Collection", "Earthy, aromatic and long-lasting scents."],
    ],
  );
  for (const c of NOTE_CATEGORIES) {
    assert.equal(c.href, `/notes/${c.slug}`, `${c.slug}: Explore Collection has a page`);
    assert.ok(c.image.key || c.image.src?.startsWith("https://images.unsplash.com/"), `${c.slug}: existing image pipeline (S3 key or the allowed photo CDN)`);
    assert.ok(c.image.alt.length > 10 && c.image.credit?.photographer, `${c.slug}: alt text and credit`);
  }
  assert.ok(!/patchouli/i.test(NOTE_CATEGORIES.find((c) => c.slug === "patchouli")!.image.alt), "interim leaf photo is not described as patchouli");
  console.log("   ✓ citrus, woody, floral, oud, spicy, patchouli with labels, descriptions, pages and images");
}

console.log("2. The new family pages list products by their confirmed notes...");
{
  const p = (slug: string, notes: string[]) => ({ slug, name: slug, collections: [], bestseller: false, keywords: [], notes: { top: notes.map((name) => ({ name })), heart: [], base: [] } });
  const products = [p("A", ["Pink Pepper", "Bergamot"]), p("B", ["Cinnamon Bark"]), p("C", ["Indonesian Patchouli"]), p("D", ["Rose"]), p("E", ["Gingerbread"])];
  assert.deepEqual(selectNoteFamily(products, "spicy").map((x) => x.slug), ["A", "B"]);
  assert.deepEqual(selectNoteFamily(products, "patchouli").map((x) => x.slug), ["C"]);
  assert.ok(inNoteFamily(products[2], "woody"), "patchouli stays woody too (several families allowed)");
  assert.equal(inNoteFamily(products[4], "spicy"), false, "whole words only");
  assert.deepEqual(Object.keys(NOTE_FAMILY_WORDS), NOTE_CATEGORIES.map((c) => c.slug), "a word list for every collection");
  console.log("   ✓ spicy (pepper, cinnamon…) and patchouli families; patchouli remains woody");
}

console.log("3. Homepage: same position, one section, carousel; /notes keeps a grid...");
{
  const home = read("src/app/page.tsx");
  const order = ["<HeroSection />", "<HomeBenefits />", "<HomeCollections />", "<ExploreByNotes />", "<BestSellers />", "<InstagramReels />", "<BrandStory />", "<FaqSection />"].map((t) => home.indexOf(t));
  assert.ok(order.every((i, k) => i > 0 && (k === 0 || i > order[k - 1])), "homepage order unchanged");
  assert.equal(home.split("<ExploreByNotes").length - 1, 1, "no duplicate section");
  assert.match(read("src/app/notes/page.tsx"), /<ExploreByNotes headingLevel="h1" layout="grid" \/>/);
  const section = read("src/components/notes/ExploreByNotes.tsx");
  assert.match(section, /<ProductCarousel\s+label="Fragrance note collections"\s+controlNoun="collections"[\s\S]*?subtleArrows\s+drag\s+>/, "shared carousel: mouse drag, subtle arrows");
  assert.match(section, /overflow-x-clip/, "never widens the page");
  assert.match(section, /data-carousel-media/, "arrows centre on the photograph");
  assert.match(section, /after:absolute after:inset-0/, "whole card opens the collection");
  assert.match(section, /motion-reduce:/, "reduced motion respected");
  console.log("   ✓ position unchanged, single section, carousel on the homepage, grid on /notes");
}

console.log("4. Shared carousel: collection panels unchanged...");
{
  const carousel = read("src/components/collection/ProductCarousel.tsx");
  assert.match(carousel, /const DEFAULT_SLIDE = "w-\[82%\] max-w-\[340px\] sm:w-\[calc\(\(100%-1\.25rem\)\/2\)\] sm:max-w-none 2xl:w-\[calc\(\(100%-1\.5rem\)\/2\)\]";/, "same default slide widths");
  assert.match(carousel, /trackClassName = "-mx-1 px-1 scroll-px-1 pt-1 pb-2",\s+controlNoun = "products",\s+drag = false,\s+subtleArrows = false,/, "same defaults: edges, padding, labels, arrows, no drag");
  assert.match(carousel, /disabled=\{page === 0\}/, "previous disabled at the start");
  assert.match(carousel, /disabled=\{page >= pages - 1\}/, "next disabled at the end");
  assert.match(carousel, /e\.pointerType !== "mouse"/, "drag is mouse-only; touch scrolls natively");
  assert.doesNotMatch(read("src/components/collection/CollectionPanel.tsx"), /drag|slideClassName|controlNoun/, "panels use the defaults");
  console.log("   ✓ defaults identical; arrows disable at the ends; drag opt-in, mouse only");
}

console.log("All Explore by Notes tests passed.");
