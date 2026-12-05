import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { DURATION, REPLAY_FROM, VIEWS, sampleFlight, wingTransform, wingTurn } from "@/components/motion/hummingbird-flight";
import { BIRD, BIRD_PARTS, BRANCHES, GRIPS, SCALE, beakAt, entryPose, exitPose, feedPose, isPrivatePath, legBoxes, legFrames, legOverlap, perchPose, planLeg } from "@/components/motion/hummingbird-journey";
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

console.log("3c. Site-wide journey: one colour bird flies between flowering branches in the content of every public page...");
{
  const journey = read("src/components/motion/HummingbirdJourney.tsx");
  const branchTsx = read("src/components/motion/BotanicalBranch.tsx");
  const css = read("src/components/motion/hummingbird-scene.module.css");

  // Artwork: lean vectors in the bird's source-pixel space, drawn by scripts in the repository.
  for (const [name, layer] of [...Object.entries(BIRD_PARTS), ...Object.entries(BRANCHES)]) {
    assert.match(layer.src, /^\/images\/hummingbird\/colour-[a-z-]+-[0-9a-f]{8}\.svg$/, name);
    const svg = read(path.join("public", layer.src));
    assert.match(svg, new RegExp(`viewBox="${layer.x} ${layer.y} ${layer.width} ${layer.height}"`), `${name}: drawn in the bird's own space`);
    assert.ok(svg.length < 120_000, `${name}: lean vector artwork`);
  }
  const drawing = read("scripts/draw-botanical-branches.py");
  assert.match(drawing, /PERCH_STEM = P\["stem_svg"\]/, "every branch ends in the twig the bird's feet were drawn on");
  for (const [name, b] of Object.entries(BRANCHES)) {
    const svg = read(path.join("public", b.src));
    // One amber heart per blossom: the spray carries at least 24, the phone sprig at least 12.
    assert.ok((svg.match(/fill="url\(#heart\)"/g) ?? []).length >= (name === "spray" ? 24 : 12), `${name}: full of blossoms`);
    assert.ok(svg.includes("#1d815f") && svg.includes("#ecc87e"), `${name}: emerald leaves, gold and ivory blossoms`);
    // The perched bird's feet grip the twig inside the branch drawing; the feeding blossom is in the drawing too.
    for (const [x, y] of GRIPS) assert.ok(x > b.x && x < b.x + b.width && y > b.y && y < b.y + b.height, `${name}: the twig under the feet is drawn`);
    assert.ok(b.feed[0] > b.x && b.feed[1] > b.y && b.feed[1] < BIRD.y + 200, `${name}: the feeding blossom is in open air above the twig`);
  }
  assert.ok(BRANCHES.spray.width * SCALE.desktop >= 330, "desktop branch is large (≥330px)");
  assert.ok(BIRD.height * SCALE.desktop >= 130 && BIRD.height * SCALE.phone >= 75, "a clearly visible bird on every screen");
  assert.deepEqual(BIRD_PARTS.flightWing, BIRD_ART.colour.wing, "the same colour bird as Our Story (one design)");

  // Placing the bird: on a branch (feet on the twig, mirrored for a mirrored branch) and feeding at its blossom.
  const rect = { left: 100, top: 400, width: BRANCHES.spray.width * 0.3, height: BRANCHES.spray.height * 0.3 };
  const p = perchPose("spray", rect, false, 0.3), pm = perchPose("spray", rect, true, 0.3);
  const gripX = (pose: typeof p) => pose.x + (pose.face === 1 ? GRIPS[0][0] - BIRD.x : BIRD.x + BIRD.width - GRIPS[0][0]) * 0.3;
  assert.ok(Math.abs(gripX(p) - (rect.left + (GRIPS[0][0] - BRANCHES.spray.x) * 0.3)) < 0.01, "feet on the twig");
  assert.ok(Math.abs(gripX(pm) - (rect.left + rect.width - (GRIPS[0][0] - BRANCHES.spray.x) * 0.3)) < 0.01, "feet on the twig of a mirrored branch");
  assert.equal(p.face, 1);
  assert.equal(pm.face, -1, "a mirrored branch: perched facing right");
  const feed = feedPose("spray", rect, false, 0.3);
  const beakX = feed.x + (BIRD_ART.colour.beak[0] - BIRD.x) * 0.3, beakY = feed.y + (BIRD_ART.colour.beak[1] - BIRD.y) * 0.3;
  assert.ok(Math.abs(beakX - (rect.left + (BRANCHES.spray.feed[0] + 30 - BRANCHES.spray.x) * 0.3)) < 0.01 && Math.abs(beakY - (rect.top + (BRANCHES.spray.feed[1] - BRANCHES.spray.y) * 0.3)) < 0.01, "feeds with its beak at the blossom's edge");
  assert.ok(Math.hypot(feed.x - p.x, feed.y - p.y) > 10, "the blossom is apart from the perch (it hops from one to the other)");

  // Legs: start where it is, end exactly at the perch, wings folded and feet down; smooth; wings beating in the air.
  const scale = 0.3;
  const from = entryPose(1440, p.y, scale);
  for (const bulge of [-0.3, 0.3]) {
    const plan = planLeg({ from, to: { kind: "perch", pose: p, feed }, scale, bulge, lift: 0.1 });
    const f = legFrames(plan, 60, scale, [0.012, 0.024]);
    assert.ok(f[0].x >= 1440, "arrives from beyond the right edge");
    const last = f.at(-1)!;
    assert.deepEqual([Math.round(last.x * 100) / 100, Math.round(last.y * 100) / 100, last.feet, last.fold, last.rot], [Math.round(p.x * 100) / 100, Math.round(p.y * 100) / 100, 1, 1, 0], "lands exactly on the twig: feet down, wings folded");
    let worst = 0;
    for (let i = 1; i < f.length; i++) worst = Math.max(worst, Math.hypot(f[i].x - f[i - 1].x, f[i].y - f[i - 1].y));
    assert.ok(worst <= 13, `smooth: at most 13px a frame at 60fps (${worst.toFixed(1)})`);
    for (const fr of f) if (fr.fold === 0 && fr.feet === 0) assert.ok(fr.blur || fr.wing > 0 || fr.t < 0.05, "wings beat while it flies");
    assert.ok(f.some((fr) => fr.t > 1 && Math.abs(fr.x - feed.x) < 6 && Math.abs(fr.y - feed.y) < 6), "it feeds at the blossom on the way");
  }
  // Right to left, always: every landing is flown leftwards, facing left. From the left of a branch (or right above or
  // below it), it first swings out to the right of the blossom, turns there in a hover, and comes in.
  /** Horizontal speed over the last stretch before it reaches the blossom (negative: flying left). */
  const arrivalDx = (f: ReturnType<typeof legFrames>) => {
    const i = f.findIndex((fr) => fr.t > 0.5 && Math.abs(fr.x - feed.x) < 1 && Math.abs(fr.y - feed.y) < 1);
    return f[i].x - f[i - 20].x; // over its last third of a second
  };
  const below = { ...p, y: p.y + 600 }, leftOf = { ...p, x: p.x - 500 };
  for (const [name, start] of [["entering", from], ["from a branch below", { ...below, perched: true }], ["from the left", { ...leftOf, perched: true }], ["from a visit", { ...beakAt([900, 700], scale, 1), perched: false }]] as const) {
    const f = legFrames(planLeg({ from: start, to: { kind: "perch", pose: p, feed }, scale, bulge: 0.15, lift: 0.1 }), 60, scale, []);
    assert.ok(arrivalDx(f) < -2, `${name}: arrives at the blossom flying right to left (${arrivalDx(f).toFixed(1)})`);
    const approach = f.filter((fr) => fr.t > f.at(-1)!.t - 4 && fr.feet === 0 && Math.abs(fr.x - feed.x) < BIRD.width * scale * 0.9 && fr.x > feed.x - 1);
    assert.ok(approach.every((fr) => fr.face === 1 || fr.t < approach[0].t + 0.4), `${name}: faces left on the way in`);
    assert.ok(f.slice(-40).every((fr) => fr.face === 1), `${name}: lands facing left`);
    let worst = 0;
    for (let i = 1; i < f.length; i++) worst = Math.max(worst, Math.hypot(f[i].x - f[i - 1].x, f[i].y - f[i - 1].y));
    assert.ok(worst <= 13, `${name}: smooth (${worst.toFixed(1)}px a frame)`);
    for (let i = 1; i < f.length; i++) {
      // It never flies backwards: moving right it faces right (or is turning), moving left it faces left.
      const dx = f[i].x - f[i - 1].x;
      if (Math.abs(dx) > 1.5 && f[i].feet === 0) assert.ok(Math.sign(-dx) === Math.sign(f[i].face) || Math.abs(f[i].face) < 1, `${name}: faces the way it flies (t=${f[i].t.toFixed(2)})`);
    }
  }
  // Every curve the page may choose (all bends and arches), branch to branch straight above or below, diagonally, or
  // back from a photograph: it never drifts backwards (facing one way while moving the other).
  for (const start of [{ ...p, y: p.y + 700 }, { ...p, y: p.y - 700, x: p.x + 40 }, { ...p, y: p.y + 500, x: p.x + 300 }, { ...p, x: p.x + 900, y: p.y + 200 }]) {
    for (const bulge of [-0.45, -0.3, -0.15, 0, 0.15, 0.3, 0.45]) {
      for (const lift of [-0.06, 0.06, 0.16, 0.3]) {
        for (const to of [{ kind: "perch" as const, pose: p, feed }, { kind: "visit" as const, pose: { x: p.x + 500, y: p.y + 150, face: 1 as const } }]) {
          const f = legFrames(planLeg({ from: { ...start, perched: true }, to, scale, bulge, lift }), 60, scale, []);
          for (let i = 1; i < f.length; i++) {
            const dx = f[i].x - f[i - 1].x;
            if (Math.abs(dx) > 1.5 && Math.abs(f[i].face) > 0.99) assert.ok(Math.sign(-dx) === Math.sign(f[i].face), `never backwards (bulge ${bulge}, lift ${lift}, ${to.kind}, t=${f[i].t.toFixed(2)}, dx=${dx.toFixed(1)})`);
          }
        }
      }
    }
  }
  const relocate = legFrames(planLeg({ from: { ...below, perched: true }, to: { kind: "perch", pose: p, feed }, scale, bulge: 0.15, lift: 0.1 }), 60, scale, []);
  assert.equal(relocate[0].fold, 1, "starts perched, wings folded");
  assert.ok(relocate.some((fr) => fr.face > -0.99 && fr.face < 0.99), "turns about its body, never flips");
  assert.ok(relocate.some((fr) => fr.x > feed.x + BIRD.width * scale * 0.5), "swings out to the right of the blossom first");
  // A visit: from a branch on the left it flies right to the photograph, turns to face the product, hovers (never folds or lands).
  const visit = legFrames(planLeg({ from: { ...p, perched: true }, to: { kind: "visit", pose: { x: p.x + 600, y: p.y + 100, face: 1 } }, scale, bulge: 0.15, lift: 0.1 }), 60, scale, []);
  assert.ok(visit.at(-1)!.fold === 0 && visit.at(-1)!.feet === 0 && visit.at(-1)!.face === 1, "a visit ends hovering, facing left (towards the product, the way home)");
  assert.ok(visit.some((fr) => fr.face === -1), "it flew there facing right");
  // Darting off the page (no clear way across a row of cards): ends exactly beyond the edge, never stopping or turning on screen.
  const out = exitPose(1440, p.y, scale, "right");
  const gone = legFrames(planLeg({ from: { ...p, perched: true }, to: { kind: "exit", pose: out }, scale, bulge: 0, lift: 0.06 }), 60, scale, []);
  assert.ok(gone.at(-1)!.x >= 1440 && Math.abs(gone.at(-1)!.y - out.y) < 2 && gone.at(-1)!.fold === 0, "an exit leg ends beyond the edge, still flying");
  assert.ok(entryPose(1440, 300, scale).x >= 1440 && entryPose(1440, 300, scale).face === 1, "it always comes (back) in from the right, facing left");
  // Keeping clear: of two curves, the scored overlap prefers the one that misses a heading.
  const planA = planLeg({ from, to: { kind: "perch", pose: p, feed }, scale, bulge: -0.3, lift: 0.06 });
  const boxes = legBoxes(planA, scale);
  const mid = boxes[Math.floor(boxes.length / 2)];
  assert.ok(legOverlap(planA, scale, [mid]) > 0 && legOverlap(planA, scale, [{ left: -9999, top: -9999, width: 10, height: 10 }]) === 0, "overlap scoring sees what the bird crosses");

  // The controller: one bird, Web Animations (compositor), clean lifecycle, never admin, reduced motion respected.
  assert.equal((journey.match(/\.animate\(/g) ?? []).length, 6, "bird, facing, feet, fold, wing, trailing wing");
  assert.doesNotMatch(journey, /requestAnimationFrame|sessionStorage|localStorage/, "no script frame loop; never suppressed once seen");
  assert.match(journey, /\}, \[pathname, admin\]\);/, "a fresh journey on every page");
  assert.match(journey, /io\.disconnect\(\);[\s\S]*window\.removeEventListener\("resize", onResize\);[\s\S]*stop\(\); \/\/ no stale or duplicate animations/, "cleans up observers, listeners, timers and animations");
  assert.match(journey, /prefers-reduced-motion: reduce\)"\)\.matches\) return;/, "reduced motion: no flight");
  assert.match(journey, /if \(admin\) return null;/);
  assert.match(journey, /legOverlap\(plan, scale, avoid\)/, "every flight keeps clearest of protected content");
  assert.match(journey, /const PROTECTED = "h1, h2, h3, button, input, select, textarea, form, nav, \[role='radiogroup'\], \[data-hb-avoid\]";/);
  assert.match(journey, /aria-hidden="true"/);
  assert.match(css, /\.journey \{[^}]*position: absolute;[^}]*inset: 0;[^}]*overflow: clip;[^}]*pointer-events: none;/, "over the content only, clipped, never a click");
  assert.match(css, /\.jBird \{[^}]*visibility: hidden;/, "hidden until it flies");
  assert.doesNotMatch(css.match(/\.jBird \{[^}]*\}/)![0], /filter/, "no shadow filter in flight");
  assert.doesNotMatch(css, /\[data-state="perched"\] \.jBird/, "perched: no filter over the animated parts (repainted every frame); each still part carries its own shadow");
  assert.match(css, /\.journey\[data-state="perched"\] :is\(\.perchUpper, \.perchFeet\) img,\s*\.staticBird \{\s*filter: drop-shadow/);
  assert.match(css, /@media \(prefers-reduced-motion: reduce\) \{\s*\.staticBird \{\s*display: block;/, "reduced motion: the still bird on the main branch");
  assert.match(css, /@media \(scripting: none\) \{\s*\.staticBird \{\s*display: block;/, "no JavaScript: the still bird on the main branch");
  assert.match(branchTsx, /if \(isPrivatePath\(pathname\)\) return null;/, "branches never on private routes (admin, previews, account)");
  assert.match(journey, /const admin = isPrivatePath\(pathname\);/);
  for (const path of ["/admin", "/admin/login", "/admin/products", "/admin/preview/policies/terms", "/account", "/account/orders"]) assert.ok(isPrivatePath(path), `${path}: no bird`);
  for (const path of ["/", "/perfumes", "/products/black-velvet", "/our-story", "/contact", "/administrator", "/accounts-faq"]) assert.ok(!isPrivatePath(path), `${path}: public`);
  // Its own pace for as long as the page is open; after a visit it always flies home (never hovers with still wings).
  assert.match(journey, /const wander = \(\) => \{[\s\S]*wander\(\);\s*\}, 5000 \+ Math\.random\(\) \* 4000\);/);
  // Performance: no React state (no re-render per flight); coalesced observer work; a hidden tab pauses; idle motion pauses off screen.
  assert.doesNotMatch(journey, /useState/, "the flight state is a DOM attribute, never a React render");
  assert.match(journey, /const decideSoon = coalesce\(/);
  assert.match(journey, /document\.addEventListener\("visibilitychange", onVisibility\);[\s\S]*document\.removeEventListener\("visibilitychange", onVisibility\);/, "a hidden tab pauses the flight (and the listener is removed)");
  assert.match(journey, /if \(document\.hidden\) return; \/\/ a hidden tab: no wandering/);
  assert.match(journey, /seen\.observe\(bird\);[\s\S]*seen\.disconnect\(\);/, "an off-screen bird's idle motion pauses (observer cleaned up)");
  assert.match(css, /\.journey:is\(\[data-paused\], \[data-offscreen\]\) \* \{\s*animation-play-state: paused;/);
  assert.match(journey, /const WING_RATE = 120;/, "10 samples a wing beat (a 60Hz screen shows 5)");
  assert.equal((journey.match(/\.animate\(kf\(1,/g) ?? []).length, 2, "only the wing beat is sampled at the full rate");
  // Visits only while a branch is on screen; then home to the nearest VISIBLE branch (never a distant off-screen one).
  assert.match(journey, /const visit = \(spot: HTMLElement\) => \{\s*if \(visibleBranches\(\)\.length === 0\) return false;/);
  assert.match(journey, /const seen = visibleBranches\(\);/);
  // Product photographs are visited even with a branch on the photograph's own corner (the product page): only a hover
  // spot right beside the perch, or one not fully on screen, is skipped.
  assert.doesNotMatch(journey, /parentElement\?\.querySelector\("\[data-hb-branch\]"\)/, "a branch near a photograph never rules out visiting it");
  assert.match(journey, /return onScreen && \(!pose \|\| Math\.hypot\(p\.x - pose\.x, p\.y - pose\.y\) >= 1\.5 \* w\);/);
  assert.match(journey, /const target = visibleBranches\(\)\[0\];/, "it only flies to branches whose perch the visitor can see");
  // Strict clearance: only curves with no overlap (measured on breadcrumbs' and headings' words, with air around).
  assert.match(journey, /const clear = scored\.filter\(\(x\) => x\.overlap === 0\);/);
  assert.match(journey, /const TEXTUAL = "nav, h1, h2, h3";/);
  assert.match(journey, /const CLEARANCE = 10;/);
  assert.match(journey, /el\.closest<HTMLElement>\("\[data-carousel\]"\)/, "sliding carousels: their whole title and price rows are kept clear");
  // Explicit events for verification: depart, visit, perch.
  assert.match(journey, /new CustomEvent\("hummingbird:journey"/);
  for (const t of ['"depart", spot', '"visit", spot', '"depart", target', '"perch", target']) assert.ok(journey.includes(`emit(${t}`), t);
  assert.match(journey, /ro\.disconnect\(\);/, "the layout observer is cleaned up");
  assert.match(branchTsx, /aria-hidden="true"/);

  // One controller, in the root layout over the page content; the header is the original (no bird).
  const layout = read("src/app/layout.tsx");
  assert.match(layout, /<div id="main-content" tabIndex=\{-1\} className="relative outline-none">\s*\{children\}\s*<HummingbirdJourney \/>/);
  assert.deepEqual(walk("src").filter((f) => f.endsWith(".tsx") && /<HummingbirdJourney\b/.test(read(f))), ["src/app/layout.tsx"]);
  assert.doesNotMatch(read("src/components/header/BrandLogo.tsx") + read("src/components/header/SiteHeader.tsx"), /Hummingbird|BotanicalBranch|data-hb/, "the header is free of the bird");
  assert.ok(!walk("src").some((f) => /HummingbirdPerch|HummingbirdFlyby|hummingbird-perch\.ts|hummingbird-flybys/.test(f)), "no older controllers left");

  // Branches in the content of the pages (shared page header, homepage sections, product sections, Our Story, search).
  assert.match(read("src/components/layout/PageHeader.tsx"), /\{branch \? <BesideHeading top="crumbs" \/> : null\}/);
  // Every branch grows on the left: never mirrored, never placed on the right.
  for (const f of walk("src").filter((f) => f.endsWith(".tsx"))) {
    for (const tag of read(f).match(/<(BotanicalBranch|BesideHeading)\b[^>]*>/g) ?? []) {
      assert.doesNotMatch(tag, /\bmirror\b|\bside=|(?:^|\s|")-?right-(?!\[calc\(100%)/, `${f}: ${tag} grows on the left`);
    }
  }
  assert.doesNotMatch(branchTsx + css, /data-hb-mirror/, "no mirrored branches");
  for (const f of ["src/components/collection/HomeCollections.tsx", "src/components/notes/ExploreByNotes.tsx", "src/components/product/FragranceRitual.tsx", "src/components/product/RelatedFragrances.tsx", "src/components/our-story/OurStoryView.tsx", "src/app/search/page.tsx"]) {
    assert.match(read(f), /<(BotanicalBranch|BesideHeading)\b/, `${f}: a flowering branch`);
  }
  assert.match(read("src/app/products/[slug]/page.tsx"), /data-hb-visit="inside-top-right" data-hb-product=\{data\.slug\}/, "the bird visits the product photograph");
  assert.match(read("src/app/products/[slug]/page.tsx"), /<div className="min-w-0" data-hb-avoid>\s*<ProductPurchase/, "never over the name, price, sizes or order button");
  assert.match(read("src/components/collection/ProductCard.tsx"), /data-hb-avoid>/, "never over a card's name or price");
  // Mid-page branches: one in each product grid (phones and tablets: third card; desktop: fifth), and on the product photograph.
  const grid = read("src/components/collection/ProductGrid.tsx");
  assert.match(grid, /const gridBranches = \(n: number\) => \(\{ small: n >= 3 \? 2 : -1, large: n >= 6 \? 4 : -1 \}\);/);
  assert.match(grid, /<BotanicalBranch variant="sprig"/);
  const product = read("src/app/products/[slug]/page.tsx");
  assert.equal((product.match(/<BotanicalBranch variant="sprig"/g) ?? []).length, 2, "product photograph: one sprig per layout (sticky desktop gallery: placed in the grid)");
  assert.match(read("src/app/not-found.tsx"), /<BesideHeading \/>/, "the 404 page has a branch too");
  assert.match(read("src/app/contact/page.tsx"), /<PageHeader eyebrow="We are here to help"/, "Contact: the page header's branch (on the left, clear of the breadcrumb)");
  // Never the Brand Story, gallery code, purchase code; never admin.
  for (const f of ["src/components/story/BrandStory.tsx", "src/components/product/ProductGallery.tsx", "src/components/product/ProductPurchase.tsx"]) assert.doesNotMatch(read(f), /hummingbird|BotanicalBranch|data-hb/i, `${f}: untouched`);
  assert.ok(!walk("src/app/admin").some((f) => /BotanicalBranch|HummingbirdJourney|BesideHeading/.test(read(f))), "admin pages place no branch");
  console.log("   ✓ large flowering branches in each page's content; one bird arrives, feeds, perches, flies between them and visits product photographs, keeping clear of text and controls; smooth, compositor-played; still with reduced motion; never admin or Brand Story");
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
