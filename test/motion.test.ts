import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { DURATION, REPLAY_FROM, VIEWS, sampleFlight, wingTransform, wingTurn } from "@/components/motion/hummingbird-flight";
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
  // One placement (plus the existing intro): the Our Story hero. Never on the homepage Brand Story.
  const uses = walk("src").filter((f) => f.endsWith(".tsx") && /<HummingbirdScene\b/.test(read(f)));
  assert.deepEqual(uses.sort(), ["src/components/our-story/OurStoryView.tsx"]);
  assert.doesNotMatch(read("src/components/story/BrandStory.tsx"), /Hummingbird/, "homepage Brand Story has no hummingbird");
  console.log("   ✓ logo-derived layers with a separate wing, enters and leaves beyond the frame, no visible jumps, ends as the logo, accessible, Our Story only");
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
