/**
 * Choreography of the signature hummingbird (pure: no DOM; unit-tested).
 *
 * Coordinates are the logo's source pixels (1183×1600). The bird is drawn
 * from the logo's own layers (hummingbird-layers.generated.ts); its offset
 * (dx, dy) and lean (rot) are relative to the logo pose, where it feeds from
 * the flower. With every value at 0 and the wing at rest, the scene IS the
 * logo.
 *
 * Sequence (after the brand film, Video-7412): the flowers grow from the
 * hill; the hummingbird flies in from beyond the frame, wings beating, banks
 * and brakes, hovers a beak's length from the flower, reaches in to feed,
 * draws back once and returns (as in the film), lifts away over the flowers
 * and out of the frame; after a pause it comes back and settles at the
 * flower, its wings slowing until they rest in the logo's pose.
 */

export type Point = readonly [number, number];
export interface View {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** The parts of the logo shown, per placement (the bird enters and leaves beyond them). */
export const VIEWS = {
  /** Portrait 4:5, filling the Brand Story frame. */
  frame: { x: 155, y: 1, width: 960, height: 1200 },
  /** Wide band, opening the Our Story page. */
  band: { x: 40, y: 190, width: 1190, height: 820 },
} as const satisfies Record<string, View>;

/** The bird leans and bobs about its body's centre. */
export const BODY_PIVOT: Point = [742, 742];

/** Hinge axis of the wing beat through the shoulder (degrees from +x, y down): reflecting the raised wing (tip at -36°) across it gives the film's downstroke, reaching forward and down across the chest (tip at ~150°), below the head. */
export const WING_AXIS_DEG = 57;
/** Furthest the wing turns about its axis (180 = full downstroke). */
export const WING_SWEEP_DEG = 150;

export type Ease = (t: number) => number;
const linear: Ease = (t) => t;
const easeInOut: Ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
const easeOut: Ease = (t) => 1 - (1 - t) ** 3;
const easeIn: Ease = (t) => t * t * t;
const smooth: Ease = (t) => t * t * (3 - 2 * t);
/** The easings of the flight language, shared by every placement (scene and fly-bys). */
export const EASE = { linear, easeInOut, easeOut, easeIn } as const;

/** One stretch of a flight. `P` is a point: source px here; frame/target-relative for the fly-bys (hummingbird-flybys.ts). */
export interface Segment<P = Point> {
  /** Start and end, seconds. */
  t0: number;
  t1: number;
  /** Bird position: straight (ease between two points) or along a cubic Bézier. */
  path: readonly [P, P] | readonly [P, P, P, P];
  ease: Ease;
  /** Lean, degrees (negative: body more horizontal, beak lower; positive: upright, beak up). */
  rot: readonly [number, number];
  /** Wing beats per second and depth of the beat (0..1). */
  beat: readonly [number, number];
  depth: readonly [number, number];
  /** Hover bob (source px), for the slow, hanging moments. */
  bob: readonly [number, number];
}

const OFF_RIGHT: Point = [780, -300];
const STANDOFF: Point = [64, -12];
const REST: Point = [0, 0];

/** The whole first visit (seconds). */
export const TIMELINE: readonly Segment[] = [
  // Flowers grow (0–1.3s); the bird waits beyond the frame.
  { t0: 0, t1: 1.0, path: [OFF_RIGHT, OFF_RIGHT], ease: linear, rot: [-20, -20], beat: [11, 11], depth: [1, 1], bob: [0, 0] },
  // Flies in on a falling arc, braking as it nears the flower.
  { t0: 1.0, t1: 3.3, path: [OFF_RIGHT, [470, -360], [170, -40], STANDOFF], ease: easeOut, rot: [-20, 6], beat: [11, 9], depth: [1, 0.95], bob: [0, 3] },
  // Hangs a beak's length from the flower.
  { t0: 3.3, t1: 4.1, path: [STANDOFF, STANDOFF], ease: linear, rot: [6, 3], beat: [9, 9], depth: [0.95, 0.9], bob: [3, 3] },
  // Reaches in: the beak enters the flower.
  { t0: 4.1, t1: 4.8, path: [STANDOFF, REST], ease: easeInOut, rot: [3, 0], beat: [9, 8.5], depth: [0.9, 0.85], bob: [3, 1.5] },
  // Feeds.
  { t0: 4.8, t1: 5.8, path: [REST, REST], ease: linear, rot: [0, 0], beat: [8.5, 8.5], depth: [0.85, 0.85], bob: [1.5, 1.5] },
  // Draws back and returns (the film's beat at 2.0–2.6s).
  { t0: 5.8, t1: 6.25, path: [REST, [30, -10]], ease: easeInOut, rot: [0, 5], beat: [8.5, 9], depth: [0.85, 0.9], bob: [1.5, 2] },
  { t0: 6.25, t1: 6.8, path: [[30, -10], REST], ease: easeInOut, rot: [5, 0], beat: [9, 8.5], depth: [0.9, 0.85], bob: [2, 1.5] },
  { t0: 6.8, t1: 7.6, path: [REST, REST], ease: linear, rot: [0, 0], beat: [8.5, 8.5], depth: [0.85, 0.85], bob: [1.5, 1.5] },
  // Backs out of the flower, lifting.
  { t0: 7.6, t1: 8.1, path: [REST, [36, -28]], ease: easeInOut, rot: [0, 9], beat: [8.5, 10], depth: [0.85, 1], bob: [1.5, 0] },
  // Rises clear of the flowers, then away up and to the left, out of the frame, accelerating.
  { t0: 8.1, t1: 9.9, path: [[36, -28], [30, -330], [-280, -600], [-1000, -860]], ease: easeIn, rot: [9, -14], beat: [10, 11], depth: [1, 1], bob: [0, 0] },
  // The flowers alone, for a breath.
  { t0: 9.9, t1: 11.1, path: [[-1000, -860], [-1000, -860]], ease: linear, rot: [-14, -14], beat: [11, 11], depth: [1, 1], bob: [0, 0] },
  // Returns from the right and settles straight into feeding.
  { t0: 11.1, t1: 13.5, path: [OFF_RIGHT, [420, -330], [120, -20], REST], ease: easeOut, rot: [-20, 0], beat: [11, 8.5], depth: [1, 0.85], bob: [0, 1.5] },
  // Wings slow and come to rest in the logo's pose.
  { t0: 13.5, t1: 15.0, path: [REST, REST], ease: linear, rot: [0, 0], beat: [8.5, 3], depth: [0.85, 0], bob: [1.5, 0] },
];

export const DURATION = TIMELINE[TIMELINE.length - 1].t1;
/** A replay (the scene seen again later) starts with the bird already feeding: no jump from the logo pose. */
export const REPLAY_FROM = 6.8;
/** The flowers grow during [0, REVEAL_END]. */
export const REVEAL_END = 1.3;

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

function pointOn(path: Segment["path"], t: number): Point {
  if (path.length === 2) return [lerp(path[0][0], path[1][0], t), lerp(path[0][1], path[1][1], t)];
  const [p0, p1, p2, p3] = path;
  const u = 1 - t;
  const b = (i: 0 | 1) => u * u * u * p0[i] + 3 * u * u * t * p1[i] + 3 * u * t * t * p2[i] + t * t * t * p3[i];
  return [b(0), b(1)];
}

export interface FlightState {
  dx: number;
  dy: number;
  rot: number;
  /** Wing beats per second and beat depth (0..1) right now. */
  beat: number;
  depth: number;
  /** Flower growth, 0..1. */
  reveal: number;
}

/** The bird's motion at one instant of any timeline: position (the timeline's units), lean, wing beat. */
export interface Motion {
  x: number;
  y: number;
  rot: number;
  beat: number;
  depth: number;
}

const samePoint = (p: Point) => p;

/**
 * The shared flight engine: where the bird is at time t (seconds, clamped to
 * the timeline), with its lean and wing beat. Hover bob is added from
 * `bobPhase`. `resolve` turns the timeline's points into positions (the fly-bys
 * resolve theirs against the page every frame, so the bird follows what it
 * hovers by as the page scrolls).
 */
export function sampleTimeline<P>(timeline: readonly Segment<P>[], t: number, bobPhase: number, resolve: (p: P) => Point): Motion {
  const time = Math.min(Math.max(t, 0), timeline[timeline.length - 1].t1);
  const seg = timeline.find((s) => time <= s.t1) ?? timeline[timeline.length - 1];
  const k = seg.t1 > seg.t0 ? (time - seg.t0) / (seg.t1 - seg.t0) : 1;
  const path = seg.path.map(resolve) as unknown as Segment["path"];
  const [x, y] = pointOn(path, seg.ease(k));
  const s = smooth(k);
  const bob = lerp(seg.bob[0], seg.bob[1], s);
  return {
    x: x + bob * 0.35 * Math.sin(bobPhase * 0.5),
    y: y + bob * Math.sin(bobPhase),
    rot: lerp(seg.rot[0], seg.rot[1], s) + bob * 0.3 * Math.sin(bobPhase + 0.8),
    beat: lerp(seg.beat[0], seg.beat[1], s),
    depth: lerp(seg.depth[0], seg.depth[1], s),
  };
}

/** Where the bird is at time t (seconds; clamped to the timeline). Hover bob is added from `bobPhase`. */
export function sampleFlight(t: number, bobPhase = 0): FlightState {
  const time = Math.min(Math.max(t, 0), DURATION);
  const m = sampleTimeline(TIMELINE, time, bobPhase, samePoint);
  return { dx: m.x, dy: m.y, rot: m.rot, beat: m.beat, depth: m.depth, reveal: smooth(Math.min(1, time / REVEAL_END)) };
}

/** Wing angle about its hinge for a beat phase (radians) and depth: 0 at the top of the stroke (the logo's pose). */
export const wingTurn = (phase: number, depth: number) => depth * WING_SWEEP_DEG * (0.5 - 0.5 * Math.cos(phase));

/**
 * CSS transform of the wing for a turn about its hinge axis (degrees),
 * orthographic: the wing narrows to an edge, then shows its underside
 * reaching forward. Uniform for any rendered size.
 */
export function wingTransform(turnDeg: number): string {
  if (turnDeg === 0) return "none";
  const c = Math.cos((turnDeg * Math.PI) / 180);
  return `rotate(${WING_AXIS_DEG}deg) scaleY(${c.toFixed(4)}) rotate(${-WING_AXIS_DEG}deg)`;
}

/** Visible area of a layer box within a view, as CSS percentages. */
export function boxStyle(box: { x: number; y: number; width: number; height: number }, within: View) {
  const p = (n: number) => `${(n * 100).toFixed(4)}%`;
  return {
    left: p((box.x - within.x) / within.width),
    top: p((box.y - within.y) / within.height),
    width: p(box.width / within.width),
    height: p(box.height / within.height),
  };
}
