/**
 * The site-wide hummingbird journey (pure: no DOM; unit-tested). Played by
 * HummingbirdJourney.tsx over the content of every public page, between the
 * flowering branches the pages place (BotanicalBranch.tsx).
 *
 * Everything is in the colour bird's source pixels (the logo's 1183×1600
 * space) and scaled to the page by one factor per screen size, so the bird
 * keeps the same identity and proportions everywhere. Every branch ends in the
 * twig the perched bird's feet were drawn on (scripts/draw-botanical-branches.py),
 * so a bird drawn at its own pose on a branch has its toes closed over the twig.
 *
 * A flight ("leg"): if perched, the wings open and it lifts off the twig; it
 * flies on a curve (chosen by the page to keep clear of headings and shopping
 * controls) to a blossom of the next branch and hovers there, reaching in to
 * feed; then it hops onto the twig, feet first, settles, and folds its wings.
 * A visit (a flower point, e.g. beside a product photograph) ends in a longer
 * hover instead, and the next leg takes it back to a branch.
 */
import { EASE, wingTurn, type Point } from "./hummingbird-flight";
import { BIRD_ART, type Box, type Layer } from "./hummingbird-art";

const DIR = "/images/hummingbird";

/** The perched bird's parts (the raised flight wing is the colour bird's own). */
export const BIRD_PARTS = {
  flightWing: BIRD_ART.colour.wing,
  /** Body without its head; the head turns on its own about the neck. */
  body: { src: `${DIR}/colour-perch-body-fab6f32f.svg`, x: 556, y: 570, width: 340, height: 392 },
  head: { src: `${DIR}/colour-perch-head-069fff25.svg`, x: 556, y: 572, width: 206, height: 106 },
  /** The wing folded along the back. */
  fold: { src: `${DIR}/colour-perch-wing-a84f36d9.svg`, x: 770, y: 654, width: 124, height: 256 },
  feet: { src: `${DIR}/colour-perch-feet-8ebacbba.svg`, x: 716, y: 766, width: 52, height: 52 },
} as const satisfies Record<string, Layer>;

/** The bird's own box (every part, raised wing included). */
export const BIRD: Box = { x: 556, y: 508, width: 472, height: 454 };
/** Beak tip (feeding point), and where each foot's toes close over the twig. */
export const BEAK: Point = BIRD_ART.colour.beak;
export const GRIPS: readonly Point[] = [
  [733, 799.7],
  [749, 797.8],
];
/** Pivots: the body (lean), the neck (head turns), the shoulder (wing folds), the feet (breathing). */
export const BODY_PIVOT: Point = [742, 742];
export const NECK: Point = [738, 652];
export const SHOULDER: Point = BIRD_ART.colour.hinge;
export const FEET: Point = [741, 799];
/** The flight wing turns this far (degrees, clockwise) about the shoulder as it folds along the back. */
export const FOLD_TURN_DEG = 105;

/** The flowering branches (source box; `feed`: the blossom in open air the bird feeds at before landing). */
export const BRANCHES = {
  spray: { src: `${DIR}/colour-branch-spray-c87b59f5.svg`, x: -210, y: 560, width: 1120, height: 670, feed: [536, 668] as Point },
  sprig: { src: `${DIR}/colour-branch-sprig-bf89f8ce.svg`, x: 140, y: 640, width: 790, height: 470, feed: [532, 676] as Point },
} as const satisfies Record<string, Layer & { feed: Point }>;
export type BranchName = keyof typeof BRANCHES;

/** Private routes (admin, its previews, the customer account): no bird, no branches. */
export const isPrivatePath = (pathname: string | null | undefined) => !!pathname && /^\/(admin|account)(\/|$)/.test(pathname);

/** On-page px per source px, by screen width (one bird size per screen size, everywhere). */
export const SCALE = { phone: 0.19, tablet: 0.24, desktop: 0.3 } as const;
export const scaleFor = (viewportWidth: number) => (viewportWidth >= 1024 ? SCALE.desktop : viewportWidth >= 640 ? SCALE.tablet : SCALE.phone);

export interface Rect {
  left: number;
  top: number;
  width: number;
  height: number;
}
/** Where the bird is: its box's top-left (page-layer px), and which way it faces (1: left, as drawn; -1: right). */
export interface Pose {
  x: number;
  y: number;
  face: 1 | -1;
}

/**
 * A source point of the bird, in the bird box's own px when facing `face`
 * (mirrored about the box's centre when it faces right).
 */
const inBird = (p: Point, scale: number, face: 1 | -1) => {
  const x = (p[0] - BIRD.x) * scale;
  return [face === 1 ? x : BIRD.width * scale - x, (p[1] - BIRD.y) * scale] as const;
};

/**
 * The bird perched on a branch drawn at `rect` (a mirrored branch: the bird faces right).
 * The bird's own pose on the branch's own source space: feet on the twig.
 */
export function perchPose(branch: BranchName, rect: Rect, mirrored: boolean, scale: number): Pose {
  const b = BRANCHES[branch];
  const x = (BIRD.x - b.x) * scale;
  return { x: rect.left + (mirrored ? rect.width - x - BIRD.width * scale : x), y: rect.top + (BIRD.y - b.y) * scale, face: mirrored ? -1 : 1 };
}

/** Hovering with the beak at a page point, facing `face`. */
export function beakAt(point: readonly [number, number], scale: number, face: 1 | -1): Pose {
  const [bx, by] = inBird(BEAK, scale, face);
  return { x: point[0] - bx, y: point[1] - by, face };
}

/** Feeding at a branch's blossom (just outside it: the beak at the petals' edge). */
export function feedPose(branch: BranchName, rect: Rect, mirrored: boolean, scale: number): Pose {
  const b = BRANCHES[branch];
  const fx = (b.feed[0] - b.x + 30) * scale;
  const point = [rect.left + (mirrored ? rect.width - fx : fx), rect.top + (b.feed[1] - b.y) * scale] as const;
  return beakAt(point, scale, mirrored ? -1 : 1);
}

// ---- legs ---------------------------------------------------------------------------

const { linear, easeInOut, easeOut } = EASE;
const sineInOut = (t: number) => 0.5 - 0.5 * Math.cos(Math.PI * t);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const smooth = (t: number) => t * t * (3 - 2 * t);

/** One stretch of a leg: the box's top-left moves along a curve; every other channel eases from `a` to `b`. */
interface Stretch {
  t0: number;
  t1: number;
  path: readonly [Point, Point] | readonly [Point, Point, Point, Point];
  ease: (t: number) => number;
  rot: readonly [number, number];
  beat: readonly [number, number];
  depth: readonly [number, number];
  bob: readonly [number, number];
  feet: readonly [number, number];
  fold: readonly [number, number];
  face: readonly [number, number];
}

const bez = (path: Stretch["path"], t: number): Point => {
  if (path.length === 2) return [lerp(path[0][0], path[1][0], t), lerp(path[0][1], path[1][1], t)];
  const [p0, p1, p2, p3] = path;
  const u = 1 - t;
  const c = (i: 0 | 1) => u * u * u * p0[i] + 3 * u * u * t * p1[i] + 3 * u * t * t * p2[i] + t * t * t * p3[i];
  return [c(0), c(1)];
};

export interface LegFrame {
  t: number;
  x: number;
  y: number;
  /** Lean (degrees; positive: upright), already mirrored for the way the bird faces. */
  rot: number;
  /** 1: facing left (as drawn), -1: right; in between: turning about its body. */
  face: number;
  wing: number;
  ghosts: number[];
  blur: boolean;
  feet: number;
  fold: number;
}

export interface LegPlan {
  stretches: Stretch[];
  duration: number;
}

/** perch: on a branch (feeding first); visit: hovering by a photograph; exit: out past the page edge (no stop). */
export type LegEnd = { kind: "perch" | "visit" | "exit"; pose: Pose; feed?: Pose };

/**
 * Plans a leg from `from` (perched or hovering, or `null`: beyond the right
 * edge of the page layer, at `entryY`) to a branch (feeding first) or a visit.
 * `bulge` bends the curve (fractions of the distance; the controller picks the
 * one that keeps clear of headings and shopping controls). Sizes in px.
 */
export function planLeg(o: { from: Pose & { perched: boolean }; to: LegEnd; scale: number; bulge: number; lift: number }): LegPlan {
  const { from, to, scale } = o;
  const S: Stretch[] = [];
  let t = 0;
  const birdW = BIRD.width * scale;
  const add = (dur: number, s: Omit<Stretch, "t0" | "t1">) => {
    S.push({ ...s, t0: t, t1: t + dur });
    t += dur;
  };
  const p = (pose: Pose): Point => [pose.x, pose.y];
  const fromFace = from.face;
  let at: Point = p(from);
  // Take off: wings open, then it lifts off the twig, feet tucking.
  if (from.perched) {
    add(0.35, { path: [at, at], ease: linear, rot: [0, 2], beat: [2, 9], depth: [0, 0.9], bob: [0, 0], feet: [1, 1], fold: [1, 0], face: [fromFace, fromFace] });
    const up: Point = [at[0] + fromFace * 0.04 * birdW, at[1] - 0.22 * birdW];
    add(0.45, { path: [at, up], ease: easeOut, rot: [2, 6], beat: [9, 11], depth: [0.9, 1], bob: [0, 0], feet: [1, 0], fold: [0, 0], face: [fromFace, fromFace] });
    at = up;
  }
  const target = to.feed ?? to.pose;
  const end: Point = p(target);
  const dx = end[0] - at[0], dy = end[1] - at[1];
  const dist = Math.hypot(dx, dy);
  // It faces the way it flies; it turns as it sets off (or, entering, it already faces left).
  const flyFace: 1 | -1 = dx > 0 ? -1 : 1;
  if (flyFace !== fromFace && from.perched) {
    add(0.3, { path: [at, at], ease: linear, rot: [6, 6], beat: [11, 11], depth: [1, 1], bob: [0, 2], feet: [0, 0], fold: [0, 0], face: [fromFace, flyFace] });
  }
  // The flight: a curve bent sideways by `bulge` and arched up by `lift` (birds rise between perches).
  const nx = dist ? -dy / dist : 0, ny = dist ? dx / dist : 0;
  const bend = o.bulge * dist;
  const c1: Point = [at[0] + dx * 0.3 + nx * bend, at[1] + dy * 0.3 + ny * bend - o.lift * dist];
  const c2: Point = [at[0] + dx * 0.72 + nx * bend * 0.6, at[1] + dy * 0.72 + ny * bend * 0.6 - o.lift * dist * 0.6];
  // Pace from the curve's own length (a bent curve is longer than the straight line): at most ~11px a frame at
  // 60fps at its fastest moment, never shorter than a second.
  let length = 0;
  for (let i = 1, prev = at; i <= 16; i++) {
    const q = bez([at, c1, c2, end], i / 16);
    length += Math.hypot(q[0] - prev[0], q[1] - prev[1]);
    prev = q;
  }
  const fly = Math.min(5.5, Math.max(1.1, 0.4 + length / 320));
  // From a perch it sets off gently; arriving on a page it is already flying (no standing start). Both brake to the blossom.
  add(fly, { path: [at, c1, c2, end], ease: from.perched ? sineInOut : (k) => 1 - (1 - k) ** 2, rot: [-12 * Math.min(1, dist / 300), 6], beat: [12, 10], depth: [1, 1], bob: [0, 2], feet: [0, 0], fold: [0, 0], face: [flyFace, flyFace] });
  at = end;
  if (to.kind === "exit") return { stretches: S, duration: t }; // gone past the edge: no turn, no stop
  const atFace = target.face;
  if (atFace !== flyFace) add(0.32, { path: [at, at], ease: linear, rot: [6, 6], beat: [10, 10], depth: [1, 1], bob: [2, 2], feet: [0, 0], fold: [0, 0], face: [flyFace, atFace] });
  if (to.kind === "visit") {
    // Hovers by the flower point (a slow drift in and back).
    const near: Point = [at[0] - atFace * 0.06 * birdW, at[1] + 0.03 * birdW];
    add(1.1, { path: [at, near], ease: easeInOut, rot: [6, 3], beat: [10, 9], depth: [1, 0.95], bob: [2, 3], feet: [0, 0], fold: [0, 0], face: [atFace, atFace] });
    add(1.1, { path: [near, at], ease: easeInOut, rot: [3, 6], beat: [9, 10], depth: [0.95, 1], bob: [3, 2], feet: [0, 0], fold: [0, 0], face: [atFace, atFace] });
    return { stretches: S, duration: t };
  }
  // Feeds: reaches in, draws back.
  const sip: Point = [at[0] - atFace * 0.05 * birdW, at[1] + 0.01 * birdW];
  add(0.5, { path: [at, sip], ease: easeInOut, rot: [6, 2], beat: [10, 9], depth: [1, 0.9], bob: [2, 1.5], feet: [0, 0], fold: [0, 0], face: [atFace, atFace] });
  add(0.6, { path: [sip, sip], ease: linear, rot: [2, 2], beat: [9, 9], depth: [0.9, 0.9], bob: [1.5, 1.5], feet: [0, 0], fold: [0, 0], face: [atFace, atFace] });
  add(0.45, { path: [sip, at], ease: easeInOut, rot: [2, 7], beat: [9, 10], depth: [0.9, 1], bob: [1.5, 2], feet: [0, 0], fold: [0, 0], face: [atFace, atFace] });
  // Hops onto the twig: up and over, feet coming down, settling with a little give.
  const perch = p(to.pose);
  const hdx = perch[0] - at[0], hdy = perch[1] - at[1];
  const over: Point = [perch[0], perch[1] - 0.09 * birdW];
  add(0.85, { path: [at, [at[0] + hdx * 0.35, at[1] + hdy * 0.2 - 0.14 * birdW], [over[0] - hdx * 0.1, over[1] - 0.04 * birdW], over], ease: easeInOut, rot: [7, 10], beat: [10, 10], depth: [1, 1], bob: [2, 2], feet: [0, 1], fold: [0, 0], face: [atFace, to.pose.face] });
  const give: Point = [perch[0], perch[1] + 0.008 * birdW];
  add(0.42, { path: [over, give], ease: easeInOut, rot: [10, 2], beat: [10, 7], depth: [1, 0.7], bob: [2, 0], feet: [1, 1], fold: [0, 0], face: [to.pose.face, to.pose.face] });
  add(0.25, { path: [give, perch], ease: easeOut, rot: [2, 0], beat: [7, 4], depth: [0.7, 0.3], bob: [0, 0], feet: [1, 1], fold: [0, 0], face: [to.pose.face, to.pose.face] });
  add(0.55, { path: [perch, perch], ease: linear, rot: [0, 0], beat: [4, 2], depth: [0.3, 0], bob: [0, 0], feet: [1, 1], fold: [0, 1], face: [to.pose.face, to.pose.face] });
  return { stretches: S, duration: t };
}

/**
 * The leg sampled `rate` times a second (what the browser plays, on the
 * compositor). The wing's phase is integrated over its changing beat, so the
 * beat speeds and slows without a hitch. Hover bob is in px (of a ~140px bird).
 */
export function legFrames(plan: LegPlan, rate: number, scale: number, ghostLags: readonly number[]): LegFrame[] {
  const out: LegFrame[] = [];
  const n = Math.ceil(plan.duration * rate);
  let phase = 0;
  let prevT = 0;
  const bobScale = (scale / 0.3) * 0.35;
  for (let i = 0; i <= n; i++) {
    const t = Math.min(plan.duration, i / rate);
    const s = plan.stretches.find((x) => t <= x.t1) ?? plan.stretches[plan.stretches.length - 1];
    const k = s.t1 > s.t0 ? (t - s.t0) / (s.t1 - s.t0) : 1;
    const e = smooth(k);
    const [x, y] = bez(s.path, s.ease(k));
    const beat = lerp(s.beat[0], s.beat[1], e);
    const depth = lerp(s.depth[0], s.depth[1], e);
    phase += 2 * Math.PI * beat * (t - prevT);
    prevT = t;
    const bobPhase = 2 * Math.PI * 1.6 * t;
    const bob = lerp(s.bob[0], s.bob[1], e) * bobScale;
    const face = lerp(s.face[0], s.face[1], e);
    const fold = lerp(s.fold[0], s.fold[1], e);
    out.push({
      t,
      x: x + bob * 0.35 * Math.sin(bobPhase * 0.5),
      y: y + bob * Math.sin(bobPhase),
      rot: (lerp(s.rot[0], s.rot[1], e) + bob * 0.3 * Math.sin(bobPhase + 0.8)) * Math.sign(face || 1),
      face,
      wing: wingTurn(phase, depth),
      ghosts: ghostLags.map((lag) => wingTurn(phase - 2 * Math.PI * beat * lag, depth)),
      blur: depth > 0.05 && beat > 4 && fold === 0,
      feet: lerp(s.feet[0], s.feet[1], e),
      fold,
    });
  }
  return out;
}

/** Where a leg starts when the bird comes onto the page: beyond its right (default) or left edge, a little above the target. */
export const entryPose = (layerWidth: number, targetY: number, scale: number, side: "left" | "right" = "right"): Pose & { perched: boolean } => ({
  x: side === "right" ? layerWidth + 24 : -BIRD.width * scale - 24,
  y: targetY - BIRD.height * scale * 0.6,
  face: side === "right" ? 1 : -1,
  perched: false,
});
/** Just beyond the page edge on `side`, at height `y` (where a bird darting off the page goes). */
export const exitPose = (layerWidth: number, y: number, scale: number, side: "left" | "right"): Pose => ({ x: side === "right" ? layerWidth + 24 : -BIRD.width * scale - 24, y, face: side === "right" ? -1 : 1 });

/** Samples a curve's bird boxes (for keeping clear of headings and controls). */
export function legBoxes(plan: LegPlan, scale: number, samples = 24): Rect[] {
  const frames = legFrames(plan, samples / plan.duration, scale, []);
  const w = BIRD.width * scale, h = BIRD.height * scale;
  // Nearly the whole box: the raised wing reaches its top corner (only a thin margin of air is left out).
  return frames.map((f) => ({ left: f.x + w * 0.05, top: f.y + h * 0.05, width: w * 0.9, height: h * 0.9 }));
}

/** Overlap (px²) of a leg with protected areas (headings, prices, buttons, forms…). */
export function legOverlap(plan: LegPlan, scale: number, protectedRects: readonly Rect[]): number {
  let total = 0;
  // Sampled often enough that the bird never moves more than ~20px between checks.
  for (const b of legBoxes(plan, scale, Math.max(24, Math.ceil(plan.duration * 30)))) {
    for (const r of protectedRects) {
      const w = Math.min(b.left + b.width, r.left + r.width) - Math.max(b.left, r.left);
      const h = Math.min(b.top + b.height, r.top + r.height) - Math.max(b.top, r.top);
      if (w > 0 && h > 0) total += w * h;
    }
  }
  return total;
}
