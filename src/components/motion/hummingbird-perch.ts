/**
 * The site-wide hummingbird landing (pure: no DOM; unit-tested). Played by
 * HummingbirdPerch.tsx in the header, on every public page.
 *
 * Everything is in the colour bird's source pixels (1183×1600, the logo's
 * space). The perched bird IS the colour bird's own pose (offset 0, 0): its
 * feet were drawn on the branch's twig (scripts/draw-hummingbird-perch.py),
 * so landing is simply arriving at offset 0, 0.
 *
 * Sequence: the bird waits beyond the right edge of the screen; flies in on a
 * long, gently waving curve, wings beating; brakes into a hover above the
 * twig as its feet come down; settles onto the twig; its wings slow, then
 * fold along its back. Then it stays perched (breathing, a turn of the head, a
 * stir of the feathers: CSS, hummingbird-scene.module.css). It never leaves.
 */
import { EASE, sampleTimeline, wingTurn, type Point, type Segment } from "./hummingbird-flight";
import { BIRD_ART, type Box, type Layer } from "./hummingbird-art";

/** The branch and the perched bird, with air above for the raised wing in flight. */
export const COMPOSITION: Box = { x: 246, y: 520, width: 664, height: 492 };

const DIR = "/images/hummingbird";
export const PERCH_ART = {
  branch: { src: `${DIR}/colour-branch-f851d732.svg`, ...COMPOSITION },
  /** The raised wing that beats in flight (the colour bird's own). */
  flightWing: BIRD_ART.colour.wing,
  /** Body without its head; the head turns on its own about the neck. */
  body: { src: `${DIR}/colour-perch-body-23476589.svg`, x: 556, y: 570, width: 340, height: 392 },
  head: { src: `${DIR}/colour-perch-head-0bd2da48.svg`, x: 556, y: 572, width: 206, height: 106 },
  /** The wing folded along the back. */
  fold: { src: `${DIR}/colour-perch-wing-a84f36d9.svg`, x: 770, y: 654, width: 124, height: 256 },
  feet: { src: `${DIR}/colour-perch-feet-8ebacbba.svg`, x: 716, y: 766, width: 52, height: 52 },
} as const satisfies Record<string, Layer>;

/** The bird's own box (every part, raised wing included). */
export const PERCH_BIRD: Box = { x: 556, y: 508, width: 472, height: 454 };

/** Where each foot's toes close over the top of the twig (from the drawing script). */
export const GRIPS: readonly Point[] = [
  [733, 799.7],
  [749, 797.8],
];
/** Pivots: the neck (head turns), the shoulder (wing folds; the colour bird's hinge), the feet (breathing). */
export const NECK: Point = [738, 652];
export const SHOULDER: Point = BIRD_ART.colour.hinge;
export const FEET: Point = [741, 799];
/** The flight wing turns this far (degrees, clockwise) about the shoulder as it folds along the back. */
export const FOLD_TURN_DEG = 105;

const { linear, easeInOut, easeOut } = EASE;
/** Arrives already flying (no standing start), slowing evenly all the way across: the gentlest peak speed for a long crossing. */
const sineOut = (t: number) => Math.sin((t * Math.PI) / 2);

/** Times (s): touch-down on the twig, and the whole landing. */
export const TOUCH_DOWN = 4.2;
export const PERCH_DURATION = 5.0;

/**
 * The landing, for a bird starting `offX` source px to the right of its perch
 * (just beyond the right edge of the screen: measured at run time).
 * Points are offsets from the perched pose (source px; y down).
 *
 * The crossing keeps to the logo row: low enough to pass under most of the
 * desktop search field, never below the row. It passes BEHIND the logo and
 * the search field (they are drawn above the bird: BrandLogo.tsx), so it
 * never covers them; it is in clear space whenever it is seen.
 */
export function perchTimeline(offX: number): Segment<Point>[] {
  const start: Point = [offX, 62];
  const approach: Point = [96, -12];
  const hover: Point = [4, -16];
  const touch: Point = [0, 4];
  const rest: Point = [0, 0];
  return [
    // Flies in from beyond the right edge: control points a third of the way along keep the pace even along the curve
    // (a gentle dip, then rising towards the branch), slowing steadily.
    { t0: 0, t1: 3.1, path: [start, [offX * 0.68, 82], [offX * 0.34, 18], approach], ease: sineOut, rot: [-14, 4], beat: [12, 11], depth: [1, 1], bob: [0, 2] },
    // Brakes into a hover just above the twig, body rising upright; the feet come down.
    { t0: 3.1, t1: 3.75, path: [approach, [46, -18], [14, -20], hover], ease: easeInOut, rot: [4, 10], beat: [11, 10], depth: [1, 1], bob: [2, 2] },
    // Settles onto the twig (a touch of give as it lands).
    { t0: 3.75, t1: TOUCH_DOWN, path: [hover, touch], ease: easeInOut, rot: [10, 2], beat: [10, 7], depth: [1, 0.7], bob: [2, 0] },
    { t0: TOUCH_DOWN, t1: 4.45, path: [touch, rest], ease: easeOut, rot: [2, 0], beat: [7, 4], depth: [0.7, 0.3], bob: [0, 0] },
    // Wings slow to a stop, then fold along the back.
    { t0: 4.45, t1: PERCH_DURATION, path: [rest, rest], ease: linear, rot: [0, 0], beat: [4, 2], depth: [0.3, 0], bob: [0, 0] },
  ];
}

const smooth = (a: number, b: number, t: number) => {
  const k = Math.min(1, Math.max(0, (t - a) / (b - a)));
  return k * k * (3 - 2 * k);
};

/** Feet (0 tucked, 1 down and gripping) and wing fold (0 raised wing, 1 folded) at time t. */
export function perchExtras(t: number): { feet: number; fold: number } {
  return { feet: smooth(3.25, 3.9, t), fold: smooth(4.55, PERCH_DURATION, t) };
}

/** One moment of the landing, in px (position) and degrees: what the browser animates. */
export interface PerchFrame {
  t: number;
  x: number;
  y: number;
  rot: number;
  /** Wing turn about its hinge (degrees) and the trailing copies' turns (a few ms behind) and opacity factor. */
  wing: number;
  ghosts: number[];
  blur: boolean;
  feet: number;
  fold: number;
}

/**
 * The whole landing sampled `rate` times a second, for a bird starting `offX`
 * source px right of its perch, drawn at `scale` px per source px. The
 * wing's phase is integrated over its changing beat, so the beat speeds and
 * slows without a hitch. Played as keyframes by the browser's compositor
 * (HummingbirdPerch.tsx): smooth even when the page is busy.
 */
export function perchFrames(offX: number, scale: number, rate: number, ghostLags: readonly number[]): PerchFrame[] {
  const tl = perchTimeline(offX);
  const n = Math.ceil(PERCH_DURATION * rate);
  const out: PerchFrame[] = [];
  let phase = 0;
  let prevT = 0;
  for (let i = 0; i <= n; i++) {
    const t = Math.min(PERCH_DURATION, i / rate);
    const bobPhase = 2 * Math.PI * 1.6 * t;
    const m = sampleTimeline(tl, t, bobPhase, (p) => p);
    phase += 2 * Math.PI * m.beat * (t - prevT);
    prevT = t;
    const { feet, fold } = perchExtras(t);
    out.push({
      t,
      x: m.x * scale,
      y: m.y * scale,
      rot: m.rot,
      wing: wingTurn(phase, m.depth),
      ghosts: ghostLags.map((lag) => wingTurn(phase - 2 * Math.PI * m.beat * lag, m.depth)),
      blur: m.depth > 0.05 && m.beat > 4 && fold === 0,
      feet,
      fold,
    });
  }
  return out;
}

const BANK = 60;

/**
 * How far (source px) to the right of its perch the bird must start to be
 * wholly off screen: from the composition's on-screen left edge and width.
 */
export function startOffset(viewportWidth: number, compositionLeft: number, compositionWidth: number): number {
  const scale = compositionWidth / COMPOSITION.width;
  const birdLeft = compositionLeft + (PERCH_BIRD.x - COMPOSITION.x) * scale;
  // + BANK: banked forward in flight, the beak reaches up to ~40 source px further left than when upright.
  return Math.max(200, (viewportWidth - birdLeft + 12) / scale + BANK);
}
