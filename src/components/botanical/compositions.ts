/**
 * The botanical compositions, as plant structure: a main stem from a corner,
 * with leaves, flowers, buds and side sprigs along it. `at` is the place along
 * the parent stem (0 = its base, 1 = its tip), `side` which side it grows on
 * (1 = local +y, -1 = local -y, 0 = straight on from the tip) and `ang` how far
 * it turns away from the parent (degrees). Sizes are in viewBox units.
 */

export type Part =
  | { k: "leaf"; at: number; side: -1 | 0 | 1; ang: number; len: number; tone?: 0 | 1 | 2 }
  | { k: "flower"; at: number; side: -1 | 0 | 1; ang: number; size: number; ped: number; tilt?: number }
  | { k: "bud"; at: number; side: -1 | 0 | 1; ang: number; size: number; ped: number }
  | { k: "stem"; at: number; side: -1 | 0 | 1; ang: number; len: number; bend: number; w0: number; w1: number; kids: Part[] };

export type Composition = {
  /** viewBox width and height. */
  size: readonly [number, number];
  /** Drawn mirrored (a branch from the right-hand corner). */
  mirror?: boolean;
  /** Where the main stem enters (just outside the corner) and its direction. */
  root: { x: number; y: number; rot: number; len: number; bend: number; w0: number; w1: number; kids: Part[] };
  /** Seed for each part's own sway (amplitude, period, phase), so no two move in step. */
  seed: number;
  /** Multiplies every period: one section breathes slower than the other. */
  tempo: number;
  /** Period of the whole-branch sway, seconds. */
  sway: number;
};

export const COMPOSITIONS = {
  /** Best Sellers: one generous flowering branch from the upper-left corner, with a side branch hanging down. */
  bestsellers: {
    size: [420, 290],
    seed: 7,
    tempo: 1,
    sway: 9,
    root: {
      x: -14,
      y: -14,
      rot: 38,
      len: 430,
      bend: 34,
      w0: 6.6,
      w1: 1.8,
      kids: [
        { k: "leaf", at: 0.04, side: -1, ang: 55, len: 46, tone: 2 },
        { k: "leaf", at: 0.08, side: 1, ang: 60, len: 54, tone: 0 },
        {
          k: "stem", at: 0.13, side: -1, ang: 36, len: 92, bend: -8, w0: 2.8, w1: 0.9,
          kids: [
            { k: "leaf", at: 0.18, side: 1, ang: 55, len: 38, tone: 0 },
            { k: "leaf", at: 0.3, side: -1, ang: 50, len: 34, tone: 1 },
            { k: "flower", at: 0.45, side: 1, ang: 40, size: 24, ped: 9 },
            { k: "flower", at: 0.62, side: -1, ang: 38, size: 22, ped: 10, tilt: 0.85 },
            { k: "leaf", at: 0.74, side: 1, ang: 52, len: 30, tone: 1 },
            { k: "bud", at: 0.86, side: -1, ang: 30, size: 10, ped: 7 },
            { k: "flower", at: 1, side: 0, ang: 0, size: 25, ped: 6, tilt: 0.9 },
          ],
        },
        { k: "leaf", at: 0.17, side: 1, ang: 62, len: 58, tone: 0 },
        {
          k: "stem", at: 0.22, side: 1, ang: 34, len: 110, bend: 10, w0: 2.8, w1: 0.9,
          kids: [
            { k: "leaf", at: 0.2, side: -1, ang: 50, len: 40, tone: 0 },
            { k: "leaf", at: 0.35, side: 1, ang: 58, len: 44, tone: 2 },
            { k: "flower", at: 0.5, side: -1, ang: 45, size: 23, ped: 10 },
            { k: "leaf", at: 0.62, side: 1, ang: 52, len: 36, tone: 0 },
            { k: "bud", at: 0.78, side: -1, ang: 34, size: 10, ped: 7 },
            { k: "leaf", at: 0.88, side: 1, ang: 46, len: 28, tone: 1 },
            { k: "bud", at: 1, side: 0, ang: 0, size: 9, ped: 5 },
          ],
        },
        { k: "leaf", at: 0.26, side: -1, ang: 52, len: 50, tone: 1 },
        { k: "flower", at: 0.3, side: -1, ang: 66, size: 26, ped: 12, tilt: 0.9 },
        { k: "leaf", at: 0.34, side: 1, ang: 58, len: 56, tone: 0 },
        { k: "leaf", at: 0.4, side: -1, ang: 48, len: 48, tone: 2 },
        {
          k: "stem", at: 0.46, side: -1, ang: 40, len: 80, bend: 7, w0: 2.4, w1: 0.8,
          kids: [
            { k: "leaf", at: 0.22, side: 1, ang: 55, len: 36, tone: 0 },
            { k: "flower", at: 0.48, side: -1, ang: 40, size: 23, ped: 9 },
            { k: "flower", at: 0.7, side: 1, ang: 44, size: 20, ped: 9, tilt: 0.8 },
            { k: "leaf", at: 0.8, side: -1, ang: 50, len: 28, tone: 1 },
            { k: "bud", at: 1, side: 0, ang: 0, size: 10, ped: 5 },
          ],
        },
        { k: "leaf", at: 0.5, side: 1, ang: 56, len: 52, tone: 0 },
        { k: "flower", at: 0.56, side: 1, ang: 64, size: 24, ped: 11, tilt: 0.85 },
        { k: "leaf", at: 0.6, side: -1, ang: 50, len: 44, tone: 0 },
        { k: "leaf", at: 0.66, side: 1, ang: 58, len: 46, tone: 2 },
        { k: "flower", at: 0.7, side: -1, ang: 50, size: 22, ped: 10 },
        { k: "leaf", at: 0.74, side: -1, ang: 46, len: 40, tone: 1 },
        {
          k: "stem", at: 0.78, side: 1, ang: 30, len: 56, bend: -6, w0: 2, w1: 0.8,
          kids: [
            { k: "leaf", at: 0.35, side: -1, ang: 52, len: 30, tone: 1 },
            { k: "bud", at: 0.6, side: 1, ang: 32, size: 9, ped: 6 },
            { k: "bud", at: 1, side: 0, ang: 0, size: 9, ped: 5 },
          ],
        },
        { k: "leaf", at: 0.82, side: 1, ang: 52, len: 38, tone: 1 },
        { k: "leaf", at: 0.88, side: -1, ang: 50, len: 34, tone: 1 },
        { k: "bud", at: 0.93, side: 1, ang: 40, size: 9, ped: 6 },
        { k: "leaf", at: 0.96, side: -1, ang: 44, len: 26, tone: 1 },
        { k: "bud", at: 1, side: 0, ang: 0, size: 10, ped: 4 },
      ],
    },
  },

  /** Explore by Notes, upper left: a lighter, drooping sprig with smaller leaves and flowers. */
  notesLeft: {
    size: [340, 240],
    seed: 31,
    tempo: 1.16,
    sway: 10.5,
    root: {
      x: -12,
      y: -12,
      rot: 24,
      len: 300,
      bend: 30,
      w0: 4.6,
      w1: 1.4,
      kids: [
        { k: "leaf", at: 0.05, side: -1, ang: 52, len: 34, tone: 2 },
        { k: "leaf", at: 0.1, side: 1, ang: 58, len: 40, tone: 0 },
        {
          k: "stem", at: 0.15, side: -1, ang: 34, len: 66, bend: -6, w0: 2, w1: 0.8,
          kids: [
            { k: "leaf", at: 0.25, side: 1, ang: 52, len: 26, tone: 1 },
            { k: "flower", at: 0.5, side: -1, ang: 40, size: 17, ped: 7 },
            { k: "flower", at: 0.75, side: 1, ang: 42, size: 15, ped: 7, tilt: 0.85 },
            { k: "bud", at: 1, side: 0, ang: 0, size: 8, ped: 4 },
          ],
        },
        { k: "leaf", at: 0.2, side: 1, ang: 62, len: 42, tone: 0 },
        { k: "flower", at: 0.26, side: 1, ang: 70, size: 18, ped: 9, tilt: 0.85 },
        { k: "leaf", at: 0.32, side: -1, ang: 50, len: 36, tone: 1 },
        { k: "leaf", at: 0.38, side: 1, ang: 56, len: 40, tone: 2 },
        {
          k: "stem", at: 0.44, side: -1, ang: 38, len: 60, bend: 6, w0: 1.9, w1: 0.7,
          kids: [
            { k: "leaf", at: 0.25, side: 1, ang: 54, len: 26, tone: 0 },
            { k: "flower", at: 0.55, side: -1, ang: 40, size: 16, ped: 7 },
            { k: "leaf", at: 0.7, side: -1, ang: 52, len: 20, tone: 1 },
            { k: "flower", at: 1, side: 0, ang: 0, size: 15, ped: 4, tilt: 0.75 },
          ],
        },
        { k: "leaf", at: 0.5, side: 1, ang: 56, len: 36, tone: 0 },
        { k: "flower", at: 0.56, side: 1, ang: 60, size: 16, ped: 8, tilt: 0.9 },
        { k: "leaf", at: 0.62, side: -1, ang: 50, len: 32, tone: 1 },
        { k: "leaf", at: 0.68, side: 1, ang: 54, len: 32, tone: 0 },
        { k: "bud", at: 0.74, side: -1, ang: 40, size: 8, ped: 7 },
        { k: "leaf", at: 0.8, side: 1, ang: 52, len: 28, tone: 2 },
        { k: "flower", at: 0.85, side: -1, ang: 42, size: 14, ped: 6, tilt: 0.85 },
        { k: "leaf", at: 0.9, side: 1, ang: 46, len: 22, tone: 1 },
        { k: "leaf", at: 0.95, side: -1, ang: 44, len: 20, tone: 1 },
        { k: "bud", at: 1, side: 0, ang: 0, size: 8, ped: 3 },
      ],
    },
  },

  /** Explore by Notes, upper right: a shorter sprig, drawn mirrored, on its own timing. */
  notesRight: {
    size: [290, 220],
    mirror: true,
    seed: 53,
    tempo: 1.3,
    sway: 12.2,
    root: {
      x: -10,
      y: -10,
      rot: 30,
      len: 240,
      bend: 26,
      w0: 4,
      w1: 1.2,
      kids: [
        { k: "leaf", at: 0.06, side: 1, ang: 58, len: 34, tone: 0 },
        { k: "leaf", at: 0.12, side: -1, ang: 48, len: 28, tone: 1 },
        { k: "flower", at: 0.18, side: -1, ang: 36, size: 16, ped: 8 },
        { k: "leaf", at: 0.24, side: 1, ang: 62, len: 38, tone: 2 },
        {
          k: "stem", at: 0.32, side: -1, ang: 36, len: 54, bend: -5, w0: 1.8, w1: 0.7,
          kids: [
            { k: "leaf", at: 0.3, side: 1, ang: 50, len: 22, tone: 1 },
            { k: "bud", at: 0.55, side: -1, ang: 30, size: 8, ped: 5 },
            { k: "flower", at: 1, side: 0, ang: 0, size: 15, ped: 4, tilt: 0.8 },
          ],
        },
        { k: "leaf", at: 0.4, side: 1, ang: 54, len: 34, tone: 0 },
        { k: "flower", at: 0.46, side: 1, ang: 64, size: 15, ped: 8, tilt: 0.85 },
        { k: "leaf", at: 0.54, side: -1, ang: 48, len: 28, tone: 1 },
        { k: "leaf", at: 0.62, side: 1, ang: 56, len: 30, tone: 0 },
        { k: "flower", at: 0.7, side: -1, ang: 40, size: 14, ped: 6 },
        { k: "leaf", at: 0.78, side: 1, ang: 52, len: 26, tone: 2 },
        { k: "bud", at: 0.84, side: -1, ang: 36, size: 7, ped: 6 },
        { k: "leaf", at: 0.9, side: 1, ang: 46, len: 20, tone: 1 },
        { k: "bud", at: 1, side: 0, ang: 0, size: 7, ped: 3 },
      ],
    },
  },
} satisfies Record<string, Composition>;

export type CompositionId = keyof typeof COMPOSITIONS;
