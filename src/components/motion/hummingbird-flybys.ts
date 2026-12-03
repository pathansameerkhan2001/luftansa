/**
 * Fly-by choreographies of the signature hummingbird (pure: no DOM; unit-tested).
 *
 * The same flight language as the Our Story scene (hummingbird-flight.ts),
 * sampled by the same engine (sampleTimeline): the bird arrives from beyond
 * the right edge, beak first, on a falling arc, banking and braking; hangs in
 * the air with its wings beating and a slight hover bob; reaches in once; then
 * lifts and leaves, accelerating, out of its frame. It flies once per visit
 * of a placement and never rests on the page.
 *
 * A point steers the beak tip. Each axis is either a fraction of the FRAME
 * (fx, fy: the area the bird is drawn in, clipped to it) or a fraction of the
 * TARGET (tx, ty: what the bird visits), plus an offset in bird widths (bx,
 * by). Points are resolved against the page every frame, so the bird keeps
 * its place by the target while the visitor scrolls.
 */
import { EASE, type Point, type Segment } from "./hummingbird-flight";

export interface FlyPoint {
  fx?: number;
  fy?: number;
  tx?: number;
  ty?: number;
  bx?: number;
  by?: number;
}

export interface Rect {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface Flyby {
  timeline: readonly Segment<FlyPoint>[];
  /** Bird width (px) for a viewport width: clamp(min, vw × viewport, max). */
  size: { min: number; vw: number; max: number };
  /** Start once the target is this much on screen (IntersectionObserver ratio). */
  startRatio: number;
  /** Wait after the target comes into view (ms). */
  delayMs: number;
}

/** Resolve a point to viewport px. */
export function resolvePoint(p: FlyPoint, frame: Rect, target: Rect, birdWidth: number): Point {
  const x = (p.fx !== undefined ? frame.left + p.fx * frame.width : target.left + (p.tx ?? 0) * target.width) + (p.bx ?? 0) * birdWidth;
  const y = (p.fy !== undefined ? frame.top + p.fy * frame.height : target.top + (p.ty ?? 0) * target.height) + (p.by ?? 0) * birdWidth;
  return [x, y];
}

export const birdWidthFor = (f: Flyby, viewportWidth: number) => Math.min(f.size.max, Math.max(f.size.min, (f.size.vw / 100) * viewportWidth));

export const flybyDuration = (f: Flyby) => f.timeline[f.timeline.length - 1].t1;

const { linear, easeInOut, easeOut, easeIn } = EASE;
type Seg = Segment<FlyPoint>;
const hold = (t0: number, t1: number, at: FlyPoint, rot: number, beat: number, depth: number, bob: number): Seg => ({
  t0,
  t1,
  path: [at, at],
  ease: linear,
  rot: [rot, rot],
  beat: [beat, beat],
  depth: [depth, depth],
  bob: [bob, bob],
});

/**
 * The shared shape of every visit: wait beyond the frame, arrive, hover, reach
 * in, hang, lift and leave. Only the places differ.
 */
function visit(p: { off: FlyPoint; in1: FlyPoint; in2: FlyPoint; hover: FlyPoint; reach: FlyPoint; lift: FlyPoint; out1: FlyPoint; out2: FlyPoint; away: FlyPoint }, pace = 1): Seg[] {
  const s = (n: number) => n * pace;
  return [
    hold(0, s(0.25), p.off, -20, 11, 1, 0),
    // Arrives on a falling arc, braking as it nears.
    { t0: s(0.25), t1: s(2.4), path: [p.off, p.in1, p.in2, p.hover], ease: easeOut, rot: [-20, 6], beat: [11, 9], depth: [1, 0.95], bob: [0, 3] },
    // Hangs in the air.
    { t0: s(2.4), t1: s(3.3), path: [p.hover, p.hover], ease: linear, rot: [6, 3], beat: [9, 9], depth: [0.95, 0.9], bob: [3, 3] },
    // Reaches in.
    { t0: s(3.3), t1: s(3.9), path: [p.hover, p.reach], ease: easeInOut, rot: [3, 0], beat: [9, 8.5], depth: [0.9, 0.85], bob: [3, 1.5] },
    hold(s(3.9), s(4.7), p.reach, 0, 8.5, 0.85, 1.5),
    // Backs off, lifting.
    { t0: s(4.7), t1: s(5.2), path: [p.reach, p.lift], ease: easeInOut, rot: [0, 9], beat: [8.5, 10], depth: [0.85, 1], bob: [1.5, 0] },
    // Leaves up and to the left, accelerating, out of the frame.
    { t0: s(5.2), t1: s(6.8), path: [p.lift, p.out1, p.out2, p.away], ease: easeIn, rot: [9, -14], beat: [10, 11], depth: [1, 1], bob: [0, 0] },
  ];
}

export const FLYBYS = {
  /**
   * Homepage hero (white line art over the photograph). Stays in the hero's
   * upper right (above any hero text), enters from beyond its right edge and
   * leaves through its top edge.
   */
  hero: {
    size: { min: 66, vw: 9, max: 140 },
    startRatio: 0.5,
    delayMs: 900,
    timeline: visit({
      off: { fx: 1, bx: 0.9, ty: 0.04 },
      in1: { tx: 0.95, ty: 0.0 },
      in2: { tx: 0.83, ty: 0.24 },
      hover: { tx: 0.76, ty: 0.19 },
      reach: { tx: 0.735, ty: 0.205 },
      lift: { tx: 0.755, ty: 0.165 },
      out1: { tx: 0.73, ty: 0.06 },
      out2: { tx: 0.67, ty: -0.02 },
      away: { tx: 0.6, fy: 0, by: -1.4 },
    }),
  },
  /**
   * Collection pages: visits the gold flourish above the page title, hanging
   * at its upper right, then leaves over the top of the page (never over the
   * breadcrumb, title, filters or products).
   */
  flourish: {
    size: { min: 40, vw: 3.4, max: 52 },
    startRatio: 1,
    delayMs: 700,
    timeline: visit({
      off: { fx: 1, bx: 0.8, ty: 0, by: -1.4 },
      in1: { tx: 3, bx: 4, ty: 0, by: -1.6 },
      in2: { tx: 1, bx: 1.2, ty: 0, by: -0.1 },
      hover: { tx: 1, bx: 0.35, ty: 0, by: -0.2 },
      reach: { tx: 1, bx: 0.08, ty: 0.12, by: -0.12 },
      lift: { tx: 1, bx: 0.3, ty: 0, by: -0.4 },
      out1: { tx: 0.8, bx: 0.2, ty: 0, by: -1.3 },
      out2: { tx: 0.5, bx: -0.2, ty: 0, by: -2 },
      away: { tx: 0.4, bx: -0.6, fy: 0, by: -1.3 },
    }),
  },
  /**
   * Section headings (product pages: Ritual and Related Fragrances; homepage
   * collections: the second panel's wordmark). Hangs just above the end of
   * the gold hairline, clear of the eyebrow and the heading below it, then
   * leaves up and away out of the section.
   */
  hairline: {
    size: { min: 40, vw: 3.6, max: 56 },
    startRatio: 1,
    // After the heading's own fade-in (Reveal, ~0.9s).
    delayMs: 1000,
    timeline: visit({
      off: { fx: 1, bx: 0.8, ty: 0.5, by: -2.2 },
      in1: { tx: 1, bx: 5, ty: 0.5, by: -2.4 },
      in2: { tx: 1, bx: 1.4, ty: 0.5, by: -1.2 },
      hover: { tx: 1, bx: 0.45, ty: 0.5, by: -1.05 },
      reach: { tx: 1, bx: 0.25, ty: 0.5, by: -0.98 },
      lift: { tx: 1, bx: 0.4, ty: 0.5, by: -1.25 },
      out1: { tx: 1, bx: 0.1, ty: 0.5, by: -2 },
      out2: { tx: 0.6, bx: -0.4, ty: 0.5, by: -2.8 },
      away: { tx: 0.2, bx: -1, fy: 0, by: -1.3 },
    }),
  },
  /**
   * Homepage collections: hangs beside the end of the gold line by the
   * panel's "Luftansa" wordmark (open space there, clear of the collection
   * title below and the panel's border above), then leaves up and away.
   */
  wordmark: {
    size: { min: 40, vw: 3.6, max: 56 },
    startRatio: 1,
    delayMs: 1000,
    timeline: visit({
      off: { fx: 1, bx: 0.8, ty: 0.5, by: -1.6 },
      in1: { tx: 1, bx: 5, ty: 0.5, by: -1.8 },
      in2: { tx: 1, bx: 1.5, ty: 0.5, by: -0.6 },
      hover: { tx: 1, bx: 0.3, ty: 0.5, by: -0.38 },
      reach: { tx: 1, bx: 0.14, ty: 0.5, by: -0.32 },
      lift: { tx: 1, bx: 0.3, ty: 0.5, by: -0.6 },
      out1: { tx: 1, bx: 0.3, ty: 0.5, by: -1.6 },
      out2: { tx: 0.6, bx: -0.2, ty: 0.5, by: -2.6 },
      away: { tx: 0.2, bx: -1, fy: 0, by: -1.3 },
    }),
  },
} as const satisfies Record<string, Flyby>;

export type FlybyName = keyof typeof FLYBYS;
