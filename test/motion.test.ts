import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { DURATION, REPLAY_FROM, VIEWS, sampleFlight, sampleTimeline, wingTransform, wingTurn } from "@/components/motion/hummingbird-flight";
import { COMPOSITION, GRIPS, PERCH_ART, PERCH_BIRD, PERCH_DURATION, TOUCH_DOWN, perchExtras, perchFrames, perchTimeline, startOffset } from "@/components/motion/hummingbird-perch";
import { BIRD_ART } from "@/components/motion/hummingbird-art";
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
  // The scene draws the shared bird (one wing beat, one set of layers); Our Story flies the colour bird.
  assert.match(scene, /<BirdParts setWing=\{setWing\} art=\{art\} \/>/);
  assert.match(read("src/components/our-story/OurStoryView.tsx"), /<HummingbirdScene [^>]*art="colour"/);
  assert.match(scene, /paintWings\(wingRefs\.current, phase, f\.beat, f\.depth\)/);
  console.log("   ✓ logo-derived layers with a separate wing, enters and leaves beyond the frame, no visible jumps, ends as the logo, accessible, scene on Our Story only");
}

console.log("3b. The colour hummingbird: its own artwork, the logo's pose...");
{
  for (const layer of [BIRD_ART.colour.body, BIRD_ART.colour.wing]) {
    assert.match(layer.src, /^\/images\/hummingbird\/colour-(body|wing)-[0-9a-f]{8}\.svg$/);
    const svg = read(path.join("public", layer.src));
    assert.match(svg, new RegExp(`viewBox="${layer.x} ${layer.y} ${layer.width} ${layer.height}"`), "drawn in the logo's source-pixel space");
    assert.ok(svg.length < 120_000, "lean vector artwork");
    for (const colour of ["#17866b", "#2ccfc6", "#d7ab52"]) if (layer === BIRD_ART.colour.body) assert.ok(svg.includes(colour), `body uses ${colour}`);
  }
  // Same beak tip and wing hinge as the logo bird: it feeds at the same flower and beats on the same shoulder.
  assert.deepEqual(BIRD_ART.colour.hinge, BIRD_ART.ink.hinge);
  assert.ok(Math.abs(BIRD_ART.colour.beak[0] - BIRD_ART.ink.beak[0]) <= 3 && Math.abs(BIRD_ART.colour.beak[1] - BIRD_ART.ink.beak[1]) <= 3);
  assert.ok(read("scripts/draw-hummingbird-colour.py").includes("WING_BOX"), "the artwork's source is in the repository");
  console.log("   ✓ emerald, turquoise and gold vector layers in the logo's pose (same beak and hinge)");
}

console.log("3c. Site-wide landing: the colour bird flies in and lands on its branch, on every public page...");
{
  const perch = read("src/components/motion/HummingbirdPerch.tsx");
  const css = read("src/components/motion/hummingbird-scene.module.css");

  // Artwork: lean vectors in the colour bird's source-pixel space, drawn by a script in the repository.
  for (const [name, layer] of Object.entries(PERCH_ART)) {
    assert.match(layer.src, /^\/images\/hummingbird\/colour-[a-z-]+-[0-9a-f]{8}\.svg$/, name);
    const svg = read(path.join("public", layer.src));
    assert.match(svg, new RegExp(`viewBox="${layer.x} ${layer.y} ${layer.width} ${layer.height}"`), `${name}: drawn in the bird's own space`);
    assert.ok(svg.length < 100_000, `${name}: lean vector artwork`);
  }
  assert.ok(read("scripts/draw-hummingbird-perch.py").includes("def twig_at"), "feet placed from the twig's own centre line");
  for (const colour of ["#1d815f", "#dcae5a"]) assert.ok(read(path.join("public", PERCH_ART.branch.src)).includes(colour), `branch uses ${colour}`);
  assert.deepEqual(PERCH_ART.flightWing, BIRD_ART.colour.wing, "the same colour bird as Our Story (one design)");
  // The perched bird (body, head, folded wing, feet) sits inside the composition, and the feet grip the twig.
  const inside = (b: { x: number; y: number; width: number; height: number }, o: typeof COMPOSITION) => b.x >= o.x && b.y >= o.y && b.x + b.width <= o.x + o.width && b.y + b.height <= o.y + o.height;
  for (const part of [PERCH_ART.body, PERCH_ART.head, PERCH_ART.fold, PERCH_ART.feet]) assert.ok(inside(part, COMPOSITION) && inside(part, PERCH_BIRD));
  assert.ok(PERCH_BIRD.y >= COMPOSITION.y - 15 && PERCH_BIRD.y + PERCH_BIRD.height <= COMPOSITION.y + COMPOSITION.height, "even the raised wing stays (almost) within the band's height");
  for (const [x, y] of GRIPS) assert.ok(x > PERCH_ART.feet.x && x < PERCH_ART.feet.x + PERCH_ART.feet.width && y > PERCH_ART.feet.y && y < PERCH_ART.feet.y + PERCH_ART.feet.height, "grips inside the feet drawing");

  // Choreography at real sizes: 1440 (desktop), 1024, 768, 390 and 320 (phones).
  for (const [vw, left, width] of [[1440, 112, 178], [1024, 24, 178], [768, 24, 151], [390, 16, 124], [320, 16, 99]] as const) {
    const scale = width / COMPOSITION.width;
    const tl = perchTimeline(startOffset(vw, left, width));
    const at = (t: number) => sampleTimeline(tl, t, 0, (p) => p);
    // Starts wholly beyond the right edge of the screen (enters from the right).
    const birdLeftPx = (m: { x: number }) => left + (PERCH_BIRD.x - COMPOSITION.x + m.x) * scale;
    assert.ok(birdLeftPx(at(0)) > vw, `${vw}px: starts beyond the right edge`);
    let prev = at(0);
    for (let t = 1 / 60; t <= PERCH_DURATION; t += 1 / 60) {
      const m = at(t);
      assert.ok(Math.hypot(m.x - prev.x, m.y - prev.y) * scale < 30, `${vw}px: no jump at ${t.toFixed(2)}s`);
      assert.ok(m.x >= -1, `${vw}px: flies right to left, never past the branch`);
      // Never hangs still in the air: wherever it is off the twig, the wings beat.
      if (m.x > 2 || m.y < -2) assert.ok(m.beat >= 7 && m.depth >= 0.7, `${vw}px: wings beating while airborne (${t.toFixed(2)}s)`);
      // Stays in the header's logo band: the raised wing never far above it, the tail never far below.
      assert.ok((PERCH_BIRD.y + m.y - COMPOSITION.y) * scale > -14 && (PERCH_BIRD.y + PERCH_BIRD.height + m.y - COMPOSITION.y - COMPOSITION.height) * scale < 16, `${vw}px: within the band (${t.toFixed(2)}s)`);
      prev = m;
    }
    // Slows as it nears the branch.
    const speed = (t: number) => Math.hypot(at(t + 0.05).x - at(t).x, at(t + 0.05).y - at(t).y);
    assert.ok(speed(0.1) > 4 * speed(3.0), `${vw}px: brakes before landing`);
    // Smooth at 60 frames a second: never more than 12px between frames (the whole flight, as the browser plays it).
    const frames = perchFrames(startOffset(vw, left, width), scale, 60, [0.012, 0.024]);
    let worst = 0;
    for (let i = 1; i < frames.length; i++) worst = Math.max(worst, Math.hypot(frames[i].x - frames[i - 1].x, frames[i].y - frames[i - 1].y));
    assert.ok(worst <= 12, `${vw}px: at most 12px a frame at 60fps (${worst.toFixed(1)}px)`);
    assert.equal(frames.at(-1)!.t, PERCH_DURATION, "the last keyframe is the landing itself");
  }
  // The wing beat is continuous: its phase is integrated over the changing beat (no hitch as it slows).
  const wingFrames = perchFrames(3000, 0.27, 240, []);
  for (let i = 1; i < wingFrames.length; i++) assert.ok(Math.abs(wingFrames[i].wing - wingFrames[i - 1].wing) < 40, `wing moves continuously (${wingFrames[i].t.toFixed(3)}s)`);
  assert.ok(wingFrames.some((f) => f.wing > 120) && wingFrames.some((f) => f.t > 0.1 && f.t < TOUCH_DOWN && f.wing < 10), "full wing strokes in flight");
  const end = sampleTimeline(perchTimeline(3000), PERCH_DURATION, 0, (p) => p);
  assert.deepEqual([end.x, end.y, end.rot, end.depth], [0, 0, 0, 0], "lands exactly on the twig, wings still");
  assert.deepEqual(perchExtras(0), { feet: 0, fold: 0 }, "feet tucked, wing raised in flight");
  assert.equal(perchExtras(TOUCH_DOWN).feet, 1, "feet down before it touches the twig");
  assert.equal(perchExtras(TOUCH_DOWN).fold, 0, "wings fold only after landing");
  assert.deepEqual(perchExtras(PERCH_DURATION), { feet: 1, fold: 1 }, "ends gripping, wings folded");

  // Lifecycle: every load, refresh and navigation; no once-only flag; clean loop; reduced motion; never admin.
  assert.match(perch, /\}, \[pathname, admin\]\);/, "a fresh landing on every page (client-side navigation included)");
  assert.doesNotMatch(perch, /sessionStorage|localStorage|oncePerSession/, "never suppressed because the visitor saw it before");
  assert.match(perch, /stop\(\); \/\/ no stale or duplicate animations/, "animations are cancelled when the page changes (no duplicates)");
  assert.doesNotMatch(perch, /requestAnimationFrame/, "no script frame loop: the browser plays the flight");
  assert.equal((perch.match(/\.animate\(/g) ?? []).length, 5, "Web Animations (compositor): bird, feet, fold, wing, trailing wing");
  for (const m of perch.matchAll(/\(p\) => \(\{ (\w+):[^\n]*?(?:, (\w+):)?/g)) {
    for (const prop of [m[1], m[2]].filter(Boolean)) assert.ok(["transform", "opacity", "offset"].includes(prop), `keyframes animate ${prop}: transform and opacity only (compositor)`);
  }
  assert.match(perch, /typeof bird\.animate !== "function"\) return perch\("perched"\)/, "no Web Animations: simply perched");
  assert.match(perch, /prefers-reduced-motion: reduce\)"\)\.matches\) \{\s*perch\("static"\);/, "reduced motion: the still bird on its branch");
  assert.match(perch, /if \(admin\) return null;/, "never in admin (admin previews render the header)");
  assert.match(perch, /data-intro/, "waits for the homepage logo intro");
  assert.match(perch, /IntersectionObserver/, "starts when the branch is on screen");
  assert.match(perch, /fill: "both"/, "the first keyframe (beyond the edge) holds before the flight starts (no flash)");
  assert.ok(perch.indexOf("anims = [") < perch.indexOf('setState("play")'), "animations exist before the bird is shown");
  assert.match(perch, /aria-hidden="true"/);
  assert.match(perch, /aspectRatio: `\$\{COMPOSITION\.width\} \/ \$\{COMPOSITION\.height\}`/, "space reserved: no layout shift");
  assert.match(css, /\.perch \{[^}]*pointer-events: none;/, "never takes a click");
  assert.match(css, /\.perchBird \{[^}]*visibility: hidden;/, "server HTML: the branch alone until the bird is placed");
  assert.match(css, /@media \(prefers-reduced-motion: no-preference\) \{\s*\.perch\[data-state="perched"\] \.perchUpper \{\s*animation: perchBreathe/, "perched: breathing (only with motion allowed)");
  assert.match(css, /\.perch\[data-state="perched"\] \.perchHead \{\s*animation: perchLook/, "perched: looks about");
  assert.match(css, /@media \(scripting: none\)/, "no JavaScript: the still bird on its branch");
  assert.doesNotMatch(css.match(/\.perchBird \{[^}]*\}/)![0], /filter/, "no shadow filter in flight (repainted every frame)");
  assert.match(css, /\.perch:is\(\[data-state="perched"\], \[data-state="static"\]\) \.perchBird \{\s*filter: drop-shadow/, "shadow once perched");

  // One shared component in the header, so every public page (and every new one) inherits it.
  const uses = walk("src").filter((f) => f.endsWith(".tsx") && /<HummingbirdPerch\b/.test(read(f)));
  assert.deepEqual(uses, ["src/components/header/BrandLogo.tsx"]);
  assert.match(read("src/components/header/SiteHeader.tsx"), /<BrandLogo \/>/);
  assert.match(read("src/app/layout.tsx"), /<StorefrontChrome>\s*<SiteHeader \/>/, "root layout: every storefront route; hidden in /admin");
  const logo = read("src/components/header/BrandLogo.tsx");
  assert.match(logo, /className="overflow-x-clip bg-brand-ivory"/, "the bird enters from beyond the screen without widening the page");
  // It flies behind the logo and the search field: they sit above the bird, on the header's ivory.
  assert.match(logo, /<div className="relative z-0 flex min-w-0 items-center">\s*<HummingbirdPerch/);
  assert.match(logo, /const ABOVE_BIRD =\s*"relative z-\[1\] before:pointer-events-none before:absolute before:-inset-x-2\.5 before:-z-10 before:bg-\[linear-gradient\(to_right,transparent,var\(--brand-ivory\)_10px,var\(--brand-ivory\)_calc\(100%_-_10px\),transparent\)\]"/, "an ivory backing above the bird, feathered over 10px");
  assert.match(logo, /className=\{`\$\{ABOVE_BIRD_SIDES\} block focus-visible/, "logo above the bird");
  assert.match(logo, /className=\{`\$\{ABOVE_BIRD_ALL_SIDES\} hidden w-\[200px\]/, "search field above the bird");
  assert.match(logo, /const ABOVE_BIRD_SIDES = `\$\{ABOVE_BIRD\} before:inset-y-0`;/, "nothing reaches over the announcement bar");
  // Phones: at least 14px of air beside the logo, the bird kept large (narrower side padding below 400px).
  assert.match(logo, /<HummingbirdPerch className="w-\[min\(100%_-_14px,124px\)\] sm:w-\[min\(100%_-_16px,151px\)\] lg:w-\[min\(100%,178px\)\]" \/>/);
  assert.match(logo, /px-3 py-1\.5 min-\[400px\]:px-4/);
  // One bird design and one sequence: no per-page fly-bys left; never the Brand Story, gallery or purchase area.
  assert.ok(!walk("src").some((f) => /HummingbirdFlyby|hummingbird-flybys/.test(f) || /HummingbirdFlyby|data-hummingbird-(target|frame)/.test(read(f))), "no per-page fly-bys");
  for (const f of ["src/components/story/BrandStory.tsx", "src/components/product/ProductGallery.tsx", "src/components/product/ProductPurchase.tsx", "src/components/product/ProductPhoto.tsx"]) {
    assert.doesNotMatch(read(f), /hummingbird/i, `${f}: no hummingbird`);
  }
  console.log("   ✓ one colour bird and branch in the header of every public page; enters from the right, brakes, lands with its feet on the twig, folds its wings; replays on every page; still with reduced motion; never admin");
}

console.log("3d. Homepage: Brand Story then Reels on the same ivory share one gap...");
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
