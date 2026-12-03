import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { DURATION, REPLAY_FROM, VIEWS, sampleFlight, sampleTimeline, wingTransform, wingTurn } from "@/components/motion/hummingbird-flight";
import { FLYBYS, birdWidthFor, flybyDuration, resolvePoint } from "@/components/motion/hummingbird-flybys";
import { HUMMINGBIRD_LAYERS } from "@/components/motion/hummingbird-layers.generated";
import { REVEAL_CHILD, REVEAL_LINE, revealClass, staggerDelay } from "@/components/motion/reveal-classes";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (p: string) => readFileSync(path.join(ROOT, p), "utf8");
const walk = (dir: string): string[] =>
  readdirSync(path.join(ROOT, dir)).flatMap((n) => {
    const rel = `${dir}/${n}`;
    return statSync(path.join(ROOT, rel)).isDirectory() ? walk(rel) : [rel];
  });

console.log("--- Testing the site motion system ---");

console.log("1. Reveal helpers: shared by Server and Client Components...");
{
  // Values exported from a "use client" file reach Server Components only as client references
  // (calling or interpolating them renders a function stub / throws), so the helpers live in a plain module.
  assert.doesNotMatch(read("src/components/motion/reveal-classes.ts"), /^["']use client["']/m, "plain module");
  for (const file of walk("src").filter((f) => f.endsWith(".tsx"))) {
    const src = read(file);
    const m = src.match(/import \{([^}]*)\} from "@\/components\/motion\/Reveal";/);
    if (!m) continue;
    const names = m[1].split(",").map((n) => n.trim());
    const isClient = /^["']use client["']/m.test(src);
    for (const helper of ["REVEAL_CHILD", "REVEAL_LINE", "staggerDelay"]) {
      assert.ok(!names.includes(helper), `${file}: import ${helper} from motion/reveal-classes, not the client Reveal module`);
    }
    if (!isClient) assert.ok(!names.includes("revealClass") && !names.includes("useReveal"), `${file}: server file uses client-only reveal API`);
  }
  assert.equal(revealClass("idle"), "", "visible by default (server HTML, no JS, reduced motion)");
  assert.match(revealClass("shown"), /transition-\[opacity,transform,translate,scale\]/, "Tailwind v4 translate-* is the `translate` property: it must be in the transition list");
  assert.match(REVEAL_CHILD, /group-data-\[reveal=hidden\]\/reveal:opacity-0/);
  assert.match(REVEAL_CHILD, /motion-reduce:transition-none/);
  assert.match(REVEAL_LINE, /transition-\[scale\]/);
  assert.deepEqual(staggerDelay(9, 90), { transitionDelay: "360ms" }, "long lists never wait more than four steps");
  console.log("   ✓ plain helper module, server-safe imports, visible by default, capped stagger");
}

console.log("2. Transitions name the properties Tailwind v4 actually changes...");
{
  for (const file of walk("src/components").filter((f) => f.endsWith(".tsx") && !f.includes("/admin/"))) {
    for (const [, list] of read(file).matchAll(/transition-\[([a-z\-,]+)\]/g)) {
      const props = list.split(",");
      if (props.includes("transform")) {
        assert.ok(props.includes("translate") && props.includes("scale"), `${file}: transition-[${list}] would snap translate-*/scale-* utilities`);
      }
    }
  }
  console.log("   ✓ no arbitrary transform transition that silently snaps hover lifts or zooms");
}

console.log("3. Signature hummingbird: flies in, feeds, flies away, rests as the logo...");
{
  const scene = read("src/components/motion/HummingbirdScene.tsx");
  const css = read("src/components/motion/hummingbird-scene.module.css");
  // Layers are cut from the official logo by the generator; the manifest and the files agree.
  assert.match(read("scripts/build-hummingbird-layers.mjs"), /\.local\/media\/logo\/logo\.jpeg/, "built from the official logo");
  for (const [name, layer] of Object.entries(HUMMINGBIRD_LAYERS)) {
    assert.match(layer.src, new RegExp(`^/images/hummingbird/${name}-[0-9a-f]{8}\\.webp$`));
    assert.ok(statSync(path.join(ROOT, "public", layer.src)).size > 0, `${name} layer file exists`);
  }
  assert.deepEqual(Object.keys(HUMMINGBIRD_LAYERS).sort(), ["body", "bodyFill", "scene", "wing", "wingFill"], "scene, bird body and a separate wing (+ paper silhouettes)");

  // The bird (body ∪ wing, source px) relative to a view, at a flight state.
  const BIRD = { x0: HUMMINGBIRD_LAYERS.body.x, y0: HUMMINGBIRD_LAYERS.wing.y, x1: HUMMINGBIRD_LAYERS.wing.x + HUMMINGBIRD_LAYERS.wing.width, y1: HUMMINGBIRD_LAYERS.body.y + HUMMINGBIRD_LAYERS.body.height };
  const outside = (f: { dx: number; dy: number }, v: { x: number; y: number; width: number; height: number }) =>
    BIRD.x0 + f.dx > v.x + v.width || BIRD.x1 + f.dx < v.x || BIRD.y0 + f.dy > v.y + v.height || BIRD.y1 + f.dy < v.y;
  for (const v of Object.values(VIEWS)) {
    assert.ok(outside(sampleFlight(0), v), "enters from beyond the frame");
    assert.ok(outside(sampleFlight(10.5), v), "has flown out of the frame before returning");
    // Never teleports while it can be seen (the only jump is off screen, between leaving and returning).
    let prev = sampleFlight(0);
    for (let t = 1 / 60; t <= DURATION; t += 1 / 60) {
      const f = sampleFlight(t);
      // 100 source px in 1/60 s is a teleport; a fast exit moves ~40.
      if (Math.hypot(f.dx - prev.dx, f.dy - prev.dy) > 100) assert.ok(outside(f, v) && outside(prev, v), `no visible jump at ${t.toFixed(2)}s`);
      prev = f;
    }
  }
  const feeding = sampleFlight(5.3);
  assert.ok(Math.abs(feeding.dx) < 3 && Math.abs(feeding.dy) < 3, "feeds with its beak in the flower");
  assert.ok(sampleFlight(2).beat >= 8 && sampleFlight(2).depth > 0.9, "wings beat in flight");
  const end = sampleFlight(DURATION);
  assert.deepEqual([end.dx, end.dy, end.rot, end.depth, end.reveal], [0, 0, 0, 0, 1], "ends exactly in the logo pose, wings at rest");
  assert.equal(wingTransform(wingTurn(1.234, 0)), "none", "a wing at rest is untransformed");
  const replay = sampleFlight(REPLAY_FROM);
  assert.ok(Math.abs(replay.dx) + Math.abs(replay.dy) < 3, "replays start from the feeding pose (no jump from the logo)");
  // The wing turns about its own hinge (orthographic): no stretching of the bird; uniform at any size.
  assert.match(wingTransform(90), /^rotate\([\d.]+deg\) scaleY\(-?[\d.]+\) rotate\(-[\d.]+deg\)$/);
  assert.doesNotMatch(scene, /scale\(/, "the body is moved and banked, never scaled");

  assert.match(scene, /aria-hidden="true"/, "hidden from assistive technology");
  assert.match(css, /\.root \{[^}]*pointer-events: none;/, "never intercepts clicks");
  assert.match(scene, /aspectRatio: `\$\{v\.width\} \/ \$\{v\.height\}`/, "space reserved: no layout shift");
  assert.match(scene, /prefers-reduced-motion: reduce\)"\)\.matches[^]*setState\("static"\)/, "reduced motion: the still logo");
  assert.match(css, /@media \(prefers-reduced-motion: reduce\)/);
  assert.match(scene, /IntersectionObserver/, "plays only on screen");
  assert.match(scene, /cancelAnimationFrame/, "stops its loop off screen and when done");
  assert.match(scene, /fallbackShown[^]*t = REPLAY_FROM/, "late hydration continues from the still logo instead of emptying the scene");
  assert.doesNotMatch(walk("src/components/motion").map(read).join("\n"), /orbit|plume|particle/i, "no decorative trails");
  // The full scene (flowers, feeding, logo pose): the Our Story hero only. Never on the homepage Brand Story.
  const uses = walk("src").filter((f) => f.endsWith(".tsx") && /<HummingbirdScene\b/.test(read(f)));
  assert.deepEqual(uses.sort(), ["src/components/our-story/OurStoryView.tsx"]);
  assert.doesNotMatch(read("src/components/story/BrandStory.tsx"), /Hummingbird|data-hummingbird/, "homepage Brand Story has no hummingbird");
  // The scene and the fly-bys draw the same bird (one wing beat, one set of layers).
  assert.match(scene, /<BirdParts setWing=\{setWing\} \/>/);
  assert.match(scene, /paintWings\(wingRefs\.current, phase, f\.beat, f\.depth\)/);
  console.log("   ✓ logo-derived layers with a separate wing, enters and leaves beyond the frame, no visible jumps, ends as the logo, accessible, scene on Our Story only");
}

console.log("3b. Hummingbird fly-bys: same flight language, each placement wired, never on Brand Story...");
{
  const flyby = read("src/components/motion/HummingbirdFlyby.tsx");
  // Same engine as the scene.
  assert.match(flyby, /sampleTimeline\(f\.timeline/);
  assert.match(flyby, /<BirdParts setWing=\{setWing\} \/>/);
  assert.match(flyby, /paintWings\(wingRefs\.current/);
  // Accessible, no clicks, no layout, reduced motion, once.
  assert.match(flyby, /aria-hidden="true"/);
  assert.match(flyby, /prefers-reduced-motion: reduce\)"\)\.matches/);
  assert.match(flyby, /data-intro/, "waits for the homepage intro");
  assert.match(flyby, /if \(started \|\| ended\) return;/, "flies once: never restarts on scroll");
  const css = read("src/components/motion/hummingbird-scene.module.css");
  assert.match(css, /\.flyby \{[^}]*position: fixed;[^}]*pointer-events: none;[^}]*visibility: hidden;/, "fixed layer: takes no space, never a click, hidden unless flying");
  assert.match(css, /@media \(prefers-reduced-motion: reduce\) \{\s*\.flyby \{\s*display: none;/);

  // Every fly-by flight: enters from beyond its frame's right edge, leaves through its frame's top edge, never jumps.
  // As on the pages: the target sits about 120px below its frame's top (page breadcrumb, section padding).
  const frame = { left: 0, top: 0, width: 1440, height: 900 };
  const target = { left: 860, top: 120, width: 60, height: 40 };
  for (const [name, f] of Object.entries(FLYBYS)) {
    const bw = birdWidthFor(f, 1440);
    const at = (t: number) => sampleTimeline(f.timeline, t, 0, (p) => resolvePoint(p, frame, target, bw));
    assert.ok(at(0).x >= frame.width, `${name}: starts beyond the right edge`);
    assert.ok(at(flybyDuration(f)).y <= frame.top - 0.5 * bw, `${name}: ends beyond the top edge`);
    let prev = at(0);
    for (let t = 1 / 60; t <= flybyDuration(f); t += 1 / 60) {
      const m = at(t);
      assert.ok(Math.hypot(m.x - prev.x, m.y - prev.y) < 0.9 * bw, `${name}: no jump at ${t.toFixed(2)}s`);
      assert.ok(m.beat >= 8 && m.depth > 0.8, `${name}: wings always beating (never a still bird)`);
      prev = m;
    }
  }

  // Placements: hero, homepage collections, collection pages, product Ritual and Related. Not Brand Story, not the purchase area.
  const flybyUses = walk("src").filter((f) => f.endsWith(".tsx") && /<HummingbirdFlyby\b/.test(read(f))).sort();
  assert.deepEqual(flybyUses, [
    "src/app/page.tsx",
    "src/components/collection/HomeCollections.tsx",
    "src/components/layout/PageHeader.tsx",
    "src/components/product/FragranceRitual.tsx",
    "src/components/product/RelatedFragrances.tsx",
  ]);
  assert.match(read("src/app/page.tsx"), /<HummingbirdFlyby place="hero" flight="hero" tone="light" oncePerSession \/>/, "hero: white line art, once per session");
  for (const f of ["src/components/collection/SectionListing.tsx", "src/components/collection/CollectionListing.tsx", "src/app/attar/page.tsx", "src/app/collections/personality/page.tsx", "src/app/best-sellers/page.tsx"]) {
    assert.match(read(f), /<PageHeader [^>]*hummingbird>/, `${f}: collection page visited by the hummingbird`);
  }
  for (const f of ["src/app/contact/page.tsx", "src/app/faqs/page.tsx", "src/components/policies/PolicyPage.tsx"]) {
    assert.doesNotMatch(read(f), /hummingbird/, `${f}: not a collection page`);
  }
  for (const f of ["src/components/product/ProductGallery.tsx", "src/components/product/ProductPurchase.tsx", "src/components/product/ProductPhoto.tsx"]) {
    assert.doesNotMatch(read(f), /hummingbird/i, `${f}: never near the gallery or purchase area`);
  }
  console.log("   ✓ shared engine and bird, enters right and leaves top, never jumps, wings always beating, wired to hero, collections and product sections only");
}

console.log("3c. Homepage: Brand Story then Reels on the same ivory share one gap...");
{
  const css = read("src/app/globals.css");
  assert.match(css, /\[data-brand-story\]\.bg-brand-ivory \+ \[data-reels-section\] > div:not\(\[aria-hidden\]\) \{\s*padding-top: 2\.5rem;/);
  assert.match(read("src/components/reels/InstagramReels.tsx"), /<section aria-labelledby="reels-heading" className="relative overflow-hidden bg-brand-ivory" data-reels-section>/);
  console.log("   ✓ Reels top padding shortened only where it follows an ivory Brand Story");
}

console.log("4. Hero entrance: never hides the hero, never fights the intro...");
{
  const css = read("src/app/globals.css");
  assert.match(css, /@keyframes hero-settle \{\s*from \{\s*transform: scale\(1\.045\);/, "image settles (transform only; never starts invisible)");
  assert.doesNotMatch(css.match(/@keyframes hero-settle \{[\s\S]*?\n\}/)![0], /opacity/, "LCP image is painted at once");
  assert.match(css, /html\[data-intro="play"\] \.hero-light \{\s*display: none;/, "no veil under the intro");
  assert.match(css, /html\[data-intro="play"\] \.hero-rise \{\s*animation: none;/, "text never waits on JavaScript");
  assert.match(css, /\.hero-light \{\s*display: none;/, "reduced motion: no veil");
  const banner = read("src/components/hero/HeroBanner.tsx");
  assert.equal((banner.match(/<HeroLight \/>/g) ?? []).length, 3, "every CMS hero layout");
  assert.match(read("src/components/hero/HeroStage.tsx"), /i === 0 \? "hero-cinematic" : ""/, "fallback hero: first slide");
  console.log("   ✓ transform-only settle, veil and text safe under the intro, reduced motion, every hero layout");
}

console.log("5. No animation library...");
{
  const pkg = JSON.parse(read("package.json")) as { dependencies: Record<string, string>; devDependencies: Record<string, string> };
  for (const lib of ["framer-motion", "motion", "gsap", "lottie-web", "lottie-react", "@react-spring/web", "aos"]) {
    assert.ok(!(lib in pkg.dependencies) && !(lib in pkg.devDependencies), `no ${lib}`);
  }
  console.log("   ✓ CSS + IntersectionObserver only");
}

console.log("All motion system tests passed.");
