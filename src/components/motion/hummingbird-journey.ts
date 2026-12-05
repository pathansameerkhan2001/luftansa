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
 * Direction: branches grow on the LEFT of the content (never mirrored), so the
 * perched bird faces left; it comes onto every page from the RIGHT, and every
 * landing is flown right to left (from the left of a branch, it first swings
 * out to the right of the blossom and turns there).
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
  /** A stretch the page chooses (a flight's curve, a visit's hover): scored for keeping clear. Take-off, feeding and landing are fixed by the branch. */
  chosen?: boolean;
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
  /** In a stretch the page chooses (see Stretch.chosen). */
  chosen: boolean;
}

export interface LegPlan {
  stretches: Stretch[];
  duration: number;
}

/** How far it lifts off a twig before flying (bird widths). */
const LIFT_OFF = 0.13;

/** perch: on a branch (feeding first); visit: hovering by a photograph; exit: out past the page edge (no stop). */
export type LegEnd = { kind: "perch" | "visit" | "exit"; pose: Pose; feed?: Pose };

/**
 * Plans a leg from `from` (perched, hovering, or entering: beyond the right
 * edge of the page layer, see entryPose) to a branch (feeding first), a visit
 * or an exit. A branch is always reached flying right to left. `bulge` bends
 * the curve (fractions of the distance; the controller picks the one that
 * keeps clear of headings and shopping controls). Sizes in px.
 */
export function planLeg(o: { from: Pose & { perched: boolean; entering?: boolean }; to: LegEnd; scale: number; bulge: number; lift: number }): LegPlan {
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
    // A short lift (a perch can sit just below a breadcrumb: the flight that follows does the climbing).
    const up: Point = [at[0] + fromFace * 0.04 * birdW, at[1] - LIFT_OFF * birdW];
    add(0.45, { path: [at, up], ease: easeOut, rot: [2, 6], beat: [9, 11], depth: [0.9, 1], bob: [0, 0], feet: [1, 0], fold: [0, 0], face: [fromFace, fromFace] });
    at = up;
  }
  const target = to.feed ?? to.pose;
  const end: Point = p(target);
  /**
   * One flight from `a` to `b`, facing the way it flies (turning on the spot first, hovering, if it faced the
   * other way). `inbound`: the bird must arrive flying right to left (its last stretch heads left, to land).
   */
  let face: 1 | -1 = fromFace;
  const cruise = (a: Point, b: Point, c: { setOff: (k: number) => number; bulge: number; lift: number; min: number; inbound: boolean }) => {
    const dx = b[0] - a[0], dy = b[1] - a[1];
    const dist = Math.hypot(dx, dy);
    const flyFace: 1 | -1 = Math.abs(dx) < 2 ? face : dx > 0 ? -1 : 1;
    if (flyFace !== face) {
      add(0.3, { path: [a, a], ease: linear, rot: [6, 6], beat: [11, 11], depth: [1, 1], bob: [0, 2], feet: [0, 0], fold: [0, 0], face: [face, flyFace] });
      face = flyFace;
    }
    // A curve bent sideways by `bulge` and arched up by `lift` (birds rise between perches). It never doubles back
    // sideways (the bird would drift backwards, facing one way and moving the other): the control points stay in
    // order between start and end horizontally, so it always moves the way it faces; a near-vertical flight bends
    // only by rising.
    const nx = dist ? -dy / dist : 0, ny = dist ? dx / dist : 0;
    const bend = c.bulge * dist;
    const between = (v: number, from: number, to: number) => Math.min(Math.max(v, Math.min(from, to)), Math.max(from, to));
    const c1x = between(a[0] + dx * 0.3 + nx * bend, a[0], b[0]);
    const c2raw = a[0] + dx * 0.72 + nx * bend * 0.6;
    // Inbound: the curve's last stretch comes from the right, so the bird glides in to the left.
    const c2x = between(c.inbound ? Math.max(c2raw, b[0] + 0.12 * dist) : c2raw, c1x, b[0]);
    const c1: Point = [c1x, a[1] + dy * 0.3 + ny * bend - c.lift * dist];
    const c2: Point = [c2x, a[1] + dy * 0.72 + ny * bend * 0.6 - c.lift * dist * 0.6];
    // Pace from the curve's own length (a bent curve is longer than the straight line): at most ~11px a frame at
    // 60fps at its fastest moment, never shorter than `min` seconds.
    let length = 0;
    for (let i = 1, prev = a; i <= 16; i++) {
      const q = bez([a, c1, c2, b], i / 16);
      length += Math.hypot(q[0] - prev[0], q[1] - prev[1]);
      prev = q;
    }
    const fly = Math.min(5.5, Math.max(c.min, 0.4 + length / 320));
    add(fly, { path: [a, c1, c2, b], ease: c.setOff, rot: [-12 * Math.min(1, dist / 300), 6], beat: [12, 10], depth: [1, 1], bob: [0, 2], feet: [0, 0], fold: [0, 0], face: [face, face], chosen: true });
  };
  // From a perch (or a hover) it sets off gently; arriving on a page it is already flying (no standing start).
  const setOff = from.entering ? (k: number) => 1 - (1 - k) ** 2 : sineInOut;
  /**
   * A branch is always reached flying right to left, the way the bird lands on it (branches grow on the
   * left of the content). From the left of its blossom (or just beside it), it first swings out beyond the
   * blossom on the right, turns there in a hover, and comes in.
   */
  const inbound = to.kind === "perch" && target.face === 1;
  if (inbound && end[0] - at[0] > -0.6 * birdW) {
    const swing: Point = [end[0] + 0.85 * birdW, end[1] - 0.16 * birdW];
    cruise(at, swing, { setOff: sineInOut, bulge: o.bulge, lift: o.lift, min: 1.1, inbound: false });
    cruise(swing, end, { setOff: (k) => 1 - (1 - k) ** 2, bulge: 0.08, lift: 0.04, min: 0.9, inbound: true });
  } else {
    cruise(at, end, { setOff, bulge: o.bulge, lift: o.lift, min: 1.1, inbound });
  }
  at = end;
  if (to.kind === "exit") return { stretches: S, duration: t }; // gone past the edge: no turn, no stop
  const flyFace = face;
  const atFace = target.face;
  if (atFace !== flyFace) add(0.32, { path: [at, at], ease: linear, rot: [6, 6], beat: [10, 10], depth: [1, 1], bob: [2, 2], feet: [0, 0], fold: [0, 0], face: [flyFace, atFace] });
  if (to.kind === "visit") {
    // Hovers by the flower point (a slow drift in and back).
    const near: Point = [at[0] - atFace * 0.06 * birdW, at[1] + 0.03 * birdW];
    add(1.1, { path: [at, near], ease: easeInOut, rot: [6, 3], beat: [10, 9], depth: [1, 0.95], bob: [2, 3], feet: [0, 0], fold: [0, 0], face: [atFace, atFace], chosen: true });
    add(1.1, { path: [near, at], ease: easeInOut, rot: [3, 6], beat: [9, 10], depth: [0.95, 1], bob: [3, 2], feet: [0, 0], fold: [0, 0], face: [atFace, atFace], chosen: true });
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
      chosen: !!s.chosen,
    });
  }
  return out;
}

/** Where a leg starts when the bird comes onto the page: always beyond its right edge (facing left), a little above the target. */
export const entryPose = (layerWidth: number, targetY: number, scale: number): Pose & { perched: boolean; entering: boolean } => ({
  x: layerWidth + 24,
  y: targetY - BIRD.height * scale * 0.6,
  face: 1,
  perched: false,
  entering: true,
});
/** Just beyond the page edge on `side`, at height `y` (where a bird darting off the page goes). */
export const exitPose = (layerWidth: number, y: number, scale: number, side: "left" | "right"): Pose => ({ x: side === "right" ? layerWidth + 24 : -BIRD.width * scale - 24, y, face: side === "right" ? -1 : 1 });

/** The bird's box at a pose: nearly the whole box (the raised wing reaches its top corner; a thin margin of air is left out). */
const boxAt = (x: number, y: number, scale: number): Rect => {
  const w = BIRD.width * scale, h = BIRD.height * scale;
  return { left: x + w * 0.05, top: y + h * 0.05, width: w * 0.9, height: h * 0.9 };
};

/** Samples the bird boxes of a leg's chosen stretches (its flights and hovers: what the page can steer clear). */
export function legBoxes(plan: LegPlan, scale: number, samples = 24): Rect[] {
  return legFrames(plan, samples / plan.duration, scale, [])
    .filter((f) => f.chosen)
    .map((f) => boxAt(f.x, f.y, scale));
}

/**
 * Where a leg's chosen part must start and end whatever the curve: just off the perch (or where it hovers) and at
 * the blossom (or the photograph's hover spot). A protected area within its safety margin of these is kept clear by
 * its own outline only (the perches are placed clear of it; any curve has to start and end there).
 */
export function fixedBoxes(from: Pose & { perched: boolean }, to: LegEnd, scale: number): Rect[] {
  const birdW = BIRD.width * scale;
  const start = from.perched ? [from.x + from.face * 0.04 * birdW, from.y - LIFT_OFF * birdW] : [from.x, from.y];
  const end = to.feed ?? to.pose;
  return [boxAt(start[0], start[1], scale), boxAt(end.x, end.y, scale)];
}

/** Overlap (px²) of a leg with protected areas (headings, prices, buttons, forms…). */
export function legOverlap(plan: LegPlan, scale: number, protectedRects: readonly Rect[]): number {
  let total = 0;
  // Sampled often enough that the bird never moves more than ~20px between checks.
  const boxes = legBoxes(plan, scale, Math.max(24, Math.ceil(plan.duration * 30)));
  // Only what lies within the whole route's reach is checked box by box (a listing page has hundreds of protected rows).
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const q of boxes) [x0, y0, x1, y1] = [Math.min(x0, q.left), Math.min(y0, q.top), Math.max(x1, q.left + q.width), Math.max(y1, q.top + q.height)];
  const near = protectedRects.filter((q) => q.left < x1 && q.left + q.width > x0 && q.top < y1 && q.top + q.height > y0);
  for (const b of boxes) {
    for (const r of near) {
      const w = Math.min(b.left + b.width, r.left + r.width) - Math.max(b.left, r.left);
      const h = Math.min(b.top + b.height, r.top + r.height) - Math.max(b.top, r.top);
      if (w > 0 && h > 0) total += w * h;
    }
  }
  return total;
}
