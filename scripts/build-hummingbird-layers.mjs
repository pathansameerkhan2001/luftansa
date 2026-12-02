/**
 * Builds the animation layers of the signature hummingbird from the OFFICIAL
 * logo (BRAND_ASSETS.logo, 1183×1600), so the bird can fly with its own wing.
 *
 *   node scripts/build-hummingbird-layers.mjs [path/to/logo.jpeg]
 *   (default: .local/media/logo/logo.jpeg, the local copy of logo/logo.jpeg)
 *
 * Writes public/images/hummingbird/{scene,body,wing}-<hash>.webp (black ink on
 * transparency, lossless) and src/components/motion/hummingbird-layers.generated.ts.
 *
 * Everything is the logo's own ink, cut along the lines below, except one
 * small junction (≈85×35 source px) where, in the logo, the beak's upper
 * line doubles as the bottom outline of the flower's right petal. There the
 * two are redrawn as smooth strokes in the logo's line weight: the petal edge
 * for the flower and a closed beak outline for the bird, so the flower is
 * whole when the bird has flown and the bird carries a whole beak.
 * Put back together at rest, the layers are the logo.
 */
import { createHash } from "node:crypto";
import { mkdirSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const SRC = path.resolve(process.argv[2] ?? path.join(ROOT, ".local/media/logo/logo.jpeg"));
const OUT_DIR = path.join(ROOT, "public/images/hummingbird");
const MANIFEST = path.join(ROOT, "src/components/motion/hummingbird-layers.generated.ts");

/* ---- cut lines (source px) ---- */
/** The artwork: hill, stems, flowers and bird (the wordmark and tagline are not part of the scene). */
const ART = [[210, 220], [1060, 220], [1060, 975], [210, 975]];
/** The bird with its beak: everything right of the feeding flower. */
const BIRD = [[662, 450], [1040, 450], [1040, 968], [600, 968], [600, 700], [636, 640], [644, 606], [650, 589], [662, 578]];
/** The large raised wing, cut at the shoulder above the covert feathers and back line (both stay on the body). */
const WING = [[783, 652], [786, 618], [826, 560], [900, 500], [930, 498], [1045, 503], [1048, 560], [1000, 640], [950, 692], [900, 716], [866, 722], [850, 732], [834, 724], [814, 710], [802, 702], [797, 686], [788, 668]];
/** Junction redrawn as strokes: below the petal's top edge and tip loop, right of the lower petal. */
const JUNCTION = [[568, 577], [590, 577.5], [612, 580], [628, 584], [640, 589], [652, 589], [654, 616], [572, 616], [572, 590], [568, 586]];
const PETAL_EDGE = { d: "M566 578 C586 579 610 582 632 588 C636 589 639 588.5 640 587", width: 6.5 };
const BEAK = { d: "M653 595 C626 590 596 586.5 563 583 C596 590 626 598.5 653 607", width: 5.5 };
/** Wing hinge (shoulder), where the feather fan converges; the flap turns about it. */
const WING_PIVOT = [806, 694];
/** Beak tip at rest (the bird feeds here). */
const BEAK_TIP = [563, 583];

const meta = await sharp(SRC).metadata();
const W = meta.width, H = meta.height;
if (W !== 1183 || H !== 1600) throw new Error(`Expected the 1183×1600 logo, got ${W}×${H}: the cut lines are in its pixels.`);

const lum = await sharp(SRC).greyscale().raw().toBuffer();
/** 0 = paper, 1 = ink (anti-aliasing kept; JPEG noise near white dropped). */
const ink = Float32Array.from(lum, (l) => Math.min(1, Math.max(0, (235 - l) / 200)));

/** Rasterise SVG content (anti-aliased) to a 0..1 coverage map of the logo's size. */
async function coverage(body) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${body}</svg>`;
  const a = await sharp(Buffer.from(svg)).ensureAlpha().extractChannel(3).raw().toBuffer();
  return Float32Array.from(a, (v) => v / 255);
}
// Cuts are binary (crisp edges): every ink pixel goes wholly to one layer, so the layers add back up to the logo exactly.
const poly = (pts) => coverage(`<polygon points="${pts.map((p) => p.join(",")).join(" ")}" fill="#000" shape-rendering="crispEdges"/>`);
const stroke = ({ d, width }) => coverage(`<path d="${d}" fill="none" stroke="#000" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"/>`);

const [art, bird, wingCut, junction, petal, beak] = await Promise.all([poly(ART), poly(BIRD), poly(WING), poly(JUNCTION), stroke(PETAL_EDGE), stroke(BEAK)]);

const layers = { scene: new Float32Array(W * H), body: new Float32Array(W * H), wing: new Float32Array(W * H) };
for (let i = 0; i < W * H; i++) {
  const keep = ink[i] * art[i] * (1 - junction[i]);
  const birdInk = Math.max(keep * bird[i], beak[i]);
  layers.scene[i] = Math.max(keep * (1 - bird[i]), petal[i]);
  layers.wing[i] = ink[i] * art[i] * wingCut[i];
  layers.body[i] = Math.max(0, birdInk - layers.wing[i]);
}

/**
 * Paper silhouettes (the area inside an outline, plus the outline): drawn in
 * the page's paper colour under the ink, so the wing and body hide what is
 * behind them in flight, as in the film (line art crossing line art would
 * read as a scribble). At rest nothing of the logo lies inside them.
 *
 * Inside = the cut region minus everything reachable from its edge without
 * crossing ink. Flooding starts only from edges that are truly outside the
 * outline (not the wing's root cut or the beak-base cut, which open into it).
 */
function silhouette(layer, region, seedOk) {
  const wall = (i) => layer[i] > 0.3;
  const outside = new Uint8Array(W * H);
  const queue = new Int32Array(W * H);
  let head = 0, tail = 0;
  const inR = (i) => region[i] > 0.5;
  for (let y = 1; y < H - 1; y++) {
    for (let x = 1; x < W - 1; x++) {
      const i = y * W + x;
      if (!inR(i) || wall(i) || !seedOk(x, y)) continue;
      if (!inR(i - 1) || !inR(i + 1) || !inR(i - W) || !inR(i + W)) { outside[i] = 1; queue[tail++] = i; }
    }
  }
  while (head < tail) {
    const i = queue[head++];
    for (const j of [i - 1, i + 1, i - W, i + W]) {
      if (j < 0 || j >= W * H || outside[j] || !inR(j) || wall(j)) continue;
      outside[j] = 1;
      queue[tail++] = j;
    }
  }
  const fill = new Float32Array(W * H);
  for (let i = 0; i < W * H; i++) if (inR(i) && !outside[i]) fill[i] = 1;
  return fill;
}
const near = (mask, x, y, r) => {
  for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) if (mask[(y + dy) * W + x + dx] > 0.5) return true;
  return false;
};
const [px, py] = WING_PIVOT;
layers.wingFill = silhouette(layers.wing, wingCut, (x, y) => Math.hypot(x - px, y - py) > 48);
const bodyRegion = Float32Array.from(bird, (b, i) => (b > 0.5 && wingCut[i] < 0.5 && i % W >= 655 ? 1 : 0));
layers.bodyFill = silhouette(layers.body, bodyRegion, (x, y) => x > 659 && !near(wingCut, x, y, 3));

mkdirSync(OUT_DIR, { recursive: true });
for (const f of readdirSync(OUT_DIR)) if (/^(scene|body|wing|wingFill|bodyFill)-[0-9a-f]+\.webp$/.test(f)) rmSync(path.join(OUT_DIR, f));

const PAD = 4;
const manifest = {};
for (const [name, a] of Object.entries(layers)) {
  let x0 = W, y0 = H, x1 = 0, y1 = 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (a[y * W + x] > 0.02) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
  x0 = Math.max(0, x0 - PAD); y0 = Math.max(0, y0 - PAD); x1 = Math.min(W - 1, x1 + PAD); y1 = Math.min(H - 1, y1 + PAD);
  const w = x1 - x0 + 1, h = y1 - y0 + 1;
  const rgba = Buffer.alloc(w * h * 4); // black ink; coverage in alpha
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) rgba[(y * w + x) * 4 + 3] = Math.round(a[(y + y0) * W + x + x0] * 255);
  const webp = await sharp(rgba, { raw: { width: w, height: h, channels: 4 } }).webp({ lossless: true, effort: 6 }).toBuffer();
  const file = `${name}-${createHash("sha256").update(webp).digest("hex").slice(0, 8)}.webp`;
  writeFileSync(path.join(OUT_DIR, file), webp);
  manifest[name] = { src: `/images/hummingbird/${file}`, x: x0, y: y0, width: w, height: h };
  console.log(`${file}  ${w}×${h} at (${x0},${y0})  ${(webp.length / 1024).toFixed(1)} KB`);
}

writeFileSync(
  MANIFEST,
  `// Generated by scripts/build-hummingbird-layers.mjs from the official logo. Do not edit.
// Boxes are in the logo's source pixels (1183×1600).

export const HUMMINGBIRD_LAYERS = ${JSON.stringify(manifest, null, 2)} as const;

/** Wing hinge (shoulder) and beak tip at rest, in source pixels. */
export const WING_PIVOT = ${JSON.stringify(WING_PIVOT)} as const;
export const BEAK_TIP = ${JSON.stringify(BEAK_TIP)} as const;
`,
);
console.log(`manifest → ${path.relative(ROOT, MANIFEST)}`);
