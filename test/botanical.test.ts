// Living botanical branches (Best Sellers, Explore by Notes): the hummingbird concept is gone, the art is
// decorative only, layered and still for reduced motion.
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { COMPOSITIONS, type Part } from "../src/components/botanical/compositions";
import { budShape, cubicAt, leafShape, petalShape, sepalShapes, stemCurve, taperedStem } from "../src/components/botanical/geometry";

const ROOT = path.resolve(__dirname, "..");
const read = (p: string) => readFileSync(path.join(ROOT, p), "utf8");

console.log("--- Living botanical ---");

console.log("1. The hummingbird animation is removed...");
{
  for (const p of ["src/components/hummingbird", "public/images/hummingbird-art", "scripts/build-hummingbird-art.mjs", "scripts/hummingbird"]) {
    assert.ok(!existsSync(path.join(ROOT, p)), `${p} removed`);
  }
  for (const f of ["src/components/bestsellers/BestSellers.tsx", "src/components/notes/ExploreByNotes.tsx", "src/app/globals.css"]) {
    assert.doesNotMatch(read(f), /hummingbird/i, `${f}: no hummingbird animation left`);
  }
  console.log("   ✓ component, assets, generator, CSS and section usages gone");
}

console.log("2. Compositions are well formed...");
{
  const walk = (parts: Part[], where: string) => {
    for (const p of parts) {
      assert.ok(p.at >= 0 && p.at <= 1, `${where}: 'at' within its stem`);
      assert.ok(Math.abs(p.ang) <= 75, `${where}: natural angle`);
      if (p.k === "stem") walk(p.kids, `${where} > sprig`);
    }
  };
  const count = (parts: Part[], k: Part["k"]): number => parts.reduce((n, p) => n + (p.k === k ? 1 : 0) + (p.k === "stem" ? count(p.kids, k) : 0), 0);
  for (const [name, c] of Object.entries(COMPOSITIONS)) {
    walk(c.root.kids, name);
    assert.ok(count(c.root.kids, "leaf") >= 8 && count(c.root.kids, "flower") >= 4 && count(c.root.kids, "bud") >= 3, `${name}: leaves, flowers and buds`);
    assert.ok(c.root.x < 0 && c.root.y < 0, `${name}: the stem enters from beyond the corner`);
  }
  const timings = Object.values(COMPOSITIONS).map((c) => `${c.sway}/${c.tempo}`);
  assert.equal(new Set(timings).size, timings.length, "each branch on its own timing");
  assert.ok(COMPOSITIONS.notesRight.mirror && !("mirror" in COMPOSITIONS.notesLeft), "notes: one branch from each upper corner");
  console.log("   ✓ every part on its stem; each branch has its own timing");
}

console.log("3. Shape builders give valid paths...");
{
  const curve = stemCurve(120, 10);
  const paths = [taperedStem(curve, 5, 1), petalShape(20, 13), budShape(16, 5), sepalShapes(16, 5), ...Object.values(leafShape(50, 18, -2))];
  for (const d of paths) {
    assert.match(d, /^M/, "starts with a move");
    assert.doesNotMatch(d, /NaN|Infinity|undefined/, "finite numbers only");
  }
  const end = cubicAt(curve, 1);
  assert.equal(Math.round(end.x), 120);
  console.log("   ✓ stems, leaves, petals, buds and sepals");
}

console.log("4. Decorative, layered, and still for reduced motion...");
{
  const c = read("src/components/botanical/LivingBotanical.tsx");
  assert.doesNotMatch(c, /^"use client"/, "server-rendered, no client JavaScript");
  assert.match(c, /aria-hidden="true"/);
  assert.match(c, /pointer-events-none absolute select-none/, "never blocks taps, swipes or carousels");
  assert.match(c, /aspectRatio/, "reserves its box: no layout shift");
  assert.match(c, /className="bt-flex"/, "each part moves about its own joint");
  assert.match(c, /"--a"[\s\S]*"--d"[\s\S]*"--o"/, "own amplitude, period and phase");
  const css = read("src/app/globals.css");
  for (const k of ["bt-sway", "bt-shadow", "bt-flex"]) assert.match(css, new RegExp(`@keyframes ${k} \\{`), `${k} keyframes`);
  const block = css.slice(css.indexOf(".botanical > svg"), css.indexOf("/* In-page links"));
  const motionStart = block.indexOf("@media (prefers-reduced-motion: no-preference)");
  assert.ok(motionStart > 0, "animations sit in a no-preference block");
  assert.doesNotMatch(block.slice(0, motionStart), /\banimation:/, "no animation outside the no-preference block");
  assert.match(block.slice(motionStart), /animation: bt-flex var\(--d\) ease-in-out var\(--o\) infinite;/);
  console.log("   ✓ aria-hidden, pass-through, reserved box, per-part motion, reduced motion still");
}

console.log("5. Placement in the sections...");
{
  const best = read("src/components/bestsellers/BestSellers.tsx");
  assert.match(best, /<LivingBotanical\s+composition="bestsellers"\s+className="top-0 left-0 -z-10 /, "Best Sellers: from the upper-left corner, behind content");
  const notes = read("src/components/notes/ExploreByNotes.tsx");
  assert.match(notes, /layout === "carousel" \? \([\s\S]*composition="notesLeft"\s+className="top-0 left-0 -z-10 [\s\S]*composition="notesRight"\s+className="top-0 right-0 -z-10 [\s\S]*\) : null\}/, "Explore by Notes (homepage): both upper corners");
  assert.match(notes, /className="cv-auto relative isolate overflow-x-clip bg-brand-cream"/, "clipped: no horizontal scroll");
  console.log("   ✓ Best Sellers upper left; Explore by Notes both upper corners (homepage only)");
}

console.log("All living botanical tests passed.");
