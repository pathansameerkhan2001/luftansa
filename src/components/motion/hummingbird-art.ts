/**
 * The two drawings of the signature hummingbird (pure data; safe anywhere).
 *
 *   ink     the official logo's own line art (scripts/build-hummingbird-layers.mjs),
 *           with paper silhouettes so it hides what it passes in front of.
 *   colour  the full-colour Luftansa hummingbird (emerald and deep-teal plumage,
 *           iridescent turquoise throat, warm-gold accents), drawn as vector layers
 *           in the SAME pose and source-pixel space as the logo (1183×1600):
 *           same beak tip and wing hinge, so it flies with the same engine and
 *           feeds at the same flower. Source: scripts/draw-hummingbird-colour.py.
 *
 * Both are a body layer and a separate wing layer that beats on its own hinge.
 */
import { BODY_PIVOT, type Point } from "./hummingbird-flight";
import { BEAK_TIP, HUMMINGBIRD_LAYERS as L, WING_PIVOT } from "./hummingbird-layers.generated";

export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}
export type Layer = Box & { src: string };

export interface BirdArt {
  body: Layer;
  wing: Layer;
  /** Paper silhouettes (line art only). */
  bodyFill?: Layer;
  wingFill?: Layer;
  /** Wing drawn behind the body (colour: the far side of the raised wing is hidden by the back). */
  wingBehind: boolean;
  /** The bird's own box (body ∪ wing). */
  bird: Box;
  /** Wing hinge (shoulder) and beak tip, source px. */
  hinge: Point;
  beak: Point;
}

const union = (a: Box, b: Box): Box => {
  const x = Math.min(a.x, b.x), y = Math.min(a.y, b.y);
  return { x, y, width: Math.max(a.x + a.width, b.x + b.width) - x, height: Math.max(a.y + a.height, b.y + b.height) - y };
};

const COLOUR_BODY: Layer = { src: "/images/hummingbird/colour-body-3061854d.svg", x: 556, y: 570, width: 340, height: 392 };
const COLOUR_WING: Layer = { src: "/images/hummingbird/colour-wing-67f89200.svg", x: 752, y: 508, width: 276, height: 222 };

export const BIRD_ART = {
  ink: {
    body: L.body,
    wing: L.wing,
    bodyFill: L.bodyFill,
    wingFill: L.wingFill,
    wingBehind: false,
    bird: union(L.body, L.wing),
    hinge: WING_PIVOT,
    beak: BEAK_TIP,
  },
  colour: {
    body: COLOUR_BODY,
    wing: COLOUR_WING,
    wingBehind: true,
    bird: union(COLOUR_BODY, COLOUR_WING),
    hinge: WING_PIVOT,
    beak: [561, 582],
  },
} as const satisfies Record<string, BirdArt>;

export type ArtName = keyof typeof BIRD_ART;

const pct = (n: number) => `${(n * 100).toFixed(4)}%`;

/** Transform origins (CSS) and the beak tip (fractions of the bird box) of a drawing. */
export function artGeometry(art: BirdArt) {
  const b = art.bird;
  return {
    birdOrigin: `${pct((BODY_PIVOT[0] - b.x) / b.width)} ${pct((BODY_PIVOT[1] - b.y) / b.height)}`,
    /** The body pivot as fractions of the bird box (for mirroring about it). */
    pivot: { x: (BODY_PIVOT[0] - b.x) / b.width, y: (BODY_PIVOT[1] - b.y) / b.height },
    wingOrigin: `${pct((art.hinge[0] - art.wing.x) / art.wing.width)} ${pct((art.hinge[1] - art.wing.y) / art.wing.height)}`,
    beak: { x: (art.beak[0] - b.x) / b.width, y: (art.beak[1] - b.y) / b.height },
  };
}
