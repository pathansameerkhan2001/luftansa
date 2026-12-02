import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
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

console.log("3. Signature hummingbird: the original logo, decorative, calm...");
{
  const art = read("src/components/motion/HummingbirdArt.tsx");
  const css = read("src/components/motion/hummingbird.module.css");
  assert.match(art, /INTRO_LAYERS/, "animates the logo's own layers (same cut as the brand intro): nothing redrawn");
  assert.match(read("src/components/motion/HummingbirdSignature.tsx"), /BRAND_ASSETS\.logo/, "official logo file");
  assert.match(art, /aria-hidden="true"/, "hidden from assistive technology");
  assert.match(css, /\.root \{[^}]*pointer-events: none;/, "never intercepts clicks");
  assert.match(css, /aspect-ratio: 865 \/ 785;/, "space reserved: no layout shift");
  assert.match(css, /@media \(prefers-reduced-motion: reduce\)/);
  assert.match(art, /prefers-reduced-motion: reduce\)"\)\.matches/, "reduced motion: static composite");
  assert.match(css, /\.root\[data-inview="false"\] :is\(\.birdHover, \.particle\)/, "loops pause off screen");
  assert.match(css, /@media \(max-width: 639px\) \{\s*\.particle \{\s*display: none;/, "phones: no particle loop");
  // Hover keyframes move vertically only, so the stem crossing the bird/botanical seam stays continuous.
  const hover = css.match(/@keyframes hover \{([\s\S]*?)\n\}/)![1];
  for (const [, x] of hover.matchAll(/translate3d\(([^,]+),/g)) assert.equal(x.trim(), "0", "no sideways drift");
  assert.doesNotMatch(hover, /scale|rotate|skew/, "the bird is never distorted");
  // Exactly two placements (plus the existing intro): Brand Story (when it has no photo) and the Our Story hero.
  const uses = walk("src").filter((f) => f.endsWith(".tsx") && /<HummingbirdSignature\b/.test(read(f)));
  assert.deepEqual(uses.sort(), ["src/components/our-story/OurStoryView.tsx", "src/components/story/BrandStory.tsx"]);
  console.log("   ✓ logo layers only, aria-hidden, no pointer events, reserved box, reduced motion, paused off screen, two placements");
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
