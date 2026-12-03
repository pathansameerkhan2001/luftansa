import { BODY_PIVOT, boxStyle, wingTransform, wingTurn } from "./hummingbird-flight";
import { BEAK_TIP, HUMMINGBIRD_LAYERS as L, WING_PIVOT } from "./hummingbird-layers.generated";
import styles from "./hummingbird-scene.module.css";

/**
 * The bird itself, shared by every placement (the Our Story scene and the
 * fly-bys): the official logo's body and wing layers, the wing beating on its
 * own hinge, faint trailing wing copies for the blur of a fast beat, and paper
 * silhouettes so the bird hides what it passes in front of.
 */

/** The bird's own box: body ∪ wing (source px). */
export const BIRD = (() => {
  const x = Math.min(L.body.x, L.wing.x), y = Math.min(L.body.y, L.wing.y);
  return { x, y, width: Math.max(L.body.x + L.body.width, L.wing.x + L.wing.width) - x, height: Math.max(L.body.y + L.body.height, L.wing.y + L.wing.height) - y };
})();
export const pct = (n: number) => `${(n * 100).toFixed(4)}%`;
/** The bird leans and bobs about its body's centre; the wing turns about its shoulder. */
export const BIRD_ORIGIN = `${pct((BODY_PIVOT[0] - BIRD.x) / BIRD.width)} ${pct((BODY_PIVOT[1] - BIRD.y) / BIRD.height)}`;
export const WING_ORIGIN = `${pct((WING_PIVOT[0] - L.wing.x) / L.wing.width)} ${pct((WING_PIVOT[1] - L.wing.y) / L.wing.height)}`;
/** The beak tip within the bird's box (fractions): the point a fly-by steers. */
export const BEAK = { x: (BEAK_TIP[0] - BIRD.x) / BIRD.width, y: (BEAK_TIP[1] - BIRD.y) / BIRD.height } as const;
/** Faint trailing copies of the wing (a few ms behind) read as the blur of a fast beat. */
export const GHOSTS = [
  { lagS: 0.012, opacity: 0.32 },
  { lagS: 0.024, opacity: 0.14 },
];

type Box = { x: number; y: number; width: number; height: number };

/** The wing (index 0) and its trailing copies (1, 2): set by `setWing`, moved by `paintWings`. */
export type WingRefs = (HTMLElement | null)[];

/** Body, trailing wings and wing, laid out in the bird's box (place them in an element shaped like BIRD). */
export function BirdParts({ setWing }: { setWing: (i: number) => (el: HTMLElement | null) => void }) {
  /** A paper silhouette (the area inside an outline), so the part hides what is behind it. */
  const fill = (box: { src: string } & Box, within: Box) => (
    <span className={styles.fill} style={{ ...boxStyle(box, within), maskImage: `url(${box.src})`, WebkitMaskImage: `url(${box.src})` }} />
  );
  // Faint trailing copies of the wing (outline only) read as the blur of a fast beat.
  const ghost = (i: number) => (
    // eslint-disable-next-line @next/next/no-img-element -- static line-art layer from public/ (already sized; no loader needed)
    <img key={i} ref={setWing(i)} src={L.wing.src} alt="" draggable={false} decoding="async" className={styles.ghost} style={{ ...boxStyle(L.wing, BIRD), transformOrigin: WING_ORIGIN }} />
  );
  return (
    <>
      {fill(L.bodyFill, BIRD)}
      {/* eslint-disable-next-line @next/next/no-img-element -- static line-art layer from public/ */}
      <img src={L.body.src} alt="" draggable={false} decoding="async" className={styles.part} style={boxStyle(L.body, BIRD)} />
      {GHOSTS.map((_, i) => ghost(i + 1))}
      {/* The wing and its paper move as one. */}
      <span ref={setWing(0)} className={styles.wing} style={{ ...boxStyle(L.wing, BIRD), transformOrigin: WING_ORIGIN }}>
        {fill(L.wingFill, L.wing)}
        {/* eslint-disable-next-line @next/next/no-img-element -- static line-art layer from public/ */}
        <img src={L.wing.src} alt="" draggable={false} decoding="async" className={styles.part} style={{ left: 0, top: 0, width: "100%", height: "100%" }} />
      </span>
    </>
  );
}

/** One frame of the wing beat: the wing at `phase` (radians), its trailing copies a few ms behind. */
export function paintWings(wings: WingRefs, phase: number, beat: number, depth: number) {
  wings.forEach((wing, i) => {
    if (!wing) return;
    if (i === 0) {
      wing.style.transform = wingTransform(wingTurn(phase, depth));
      return;
    }
    const g = GHOSTS[i - 1];
    // The ghost shows where the wing was g.lagS ago (phase rewound at the current beat).
    const turn = wingTurn(phase - 2 * Math.PI * beat * g.lagS, depth);
    wing.style.transform = wingTransform(turn);
    wing.style.opacity = depth > 0.05 && beat > 4 ? String(g.opacity * depth) : "0";
  });
}

/** Wings folded exactly as in the logo. */
export function restWings(wings: WingRefs) {
  wings.forEach((w, i) => {
    if (!w) return;
    w.style.transform = "none";
    if (i > 0) w.style.opacity = "0";
  });
}
