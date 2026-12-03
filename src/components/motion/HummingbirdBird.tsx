import { boxStyle, wingTransform, wingTurn } from "./hummingbird-flight";
import { BIRD_ART, artGeometry, type ArtName, type Box, type Layer } from "./hummingbird-art";
import styles from "./hummingbird-scene.module.css";

/**
 * The bird of the Our Story scene (its wing beat and trailing copies are
 * shared with the site-wide journey, HummingbirdJourney.tsx): a body layer and a separate wing that beats on its own hinge, faint
 * trailing wing copies for the blur of a fast beat, and (line art) paper
 * silhouettes so the bird hides what it passes in front of. Either drawing
 * (hummingbird-art.ts): the logo's ink line art or the full-colour bird.
 */

export const pct = (n: number) => `${(n * 100).toFixed(4)}%`;

/** The logo (ink) bird's box, origins and beak: kept for the scene's line-art layout. */
const INK = artGeometry(BIRD_ART.ink);
export const BIRD = BIRD_ART.ink.bird;
export const BIRD_ORIGIN = INK.birdOrigin;
export const WING_ORIGIN = INK.wingOrigin;
export const BEAK = INK.beak;

/** Faint trailing copies of the wing (a few ms behind) read as the blur of a fast beat. */
export const GHOSTS = [
  { lagS: 0.012, opacity: 0.32 },
  { lagS: 0.024, opacity: 0.14 },
];

/** The wing (index 0) and its trailing copies (1, 2): set by `setWing`, moved by `paintWings`. */
export type WingRefs = (HTMLElement | null)[];

/** Body, trailing wings and wing, laid out in the bird's box (place them in an element shaped like the art's `bird` box). */
export function BirdParts({ setWing, art = "ink" }: { setWing: (i: number) => (el: HTMLElement | null) => void; art?: ArtName }) {
  const a = BIRD_ART[art];
  const within = a.bird;
  const { wingOrigin } = artGeometry(a);
  /** A paper silhouette (the area inside an outline), so the part hides what is behind it. */
  const fill = (box: Layer, inBox: Box) => (
    <span className={styles.fill} style={{ ...boxStyle(box, inBox), maskImage: `url(${box.src})`, WebkitMaskImage: `url(${box.src})` }} />
  );
  // Faint trailing copies of the wing read as the blur of a fast beat.
  const ghost = (i: number) => (
    // eslint-disable-next-line @next/next/no-img-element -- static artwork layer from public/ (already sized; no loader needed)
    <img key={i} ref={setWing(i)} src={a.wing.src} alt="" draggable={false} decoding="async" className={styles.ghost} style={{ ...boxStyle(a.wing, within), transformOrigin: wingOrigin }} />
  );
  const body = (
    <>
      {"bodyFill" in a ? fill(a.bodyFill, within) : null}
      {/* eslint-disable-next-line @next/next/no-img-element -- static artwork layer from public/ */}
      <img src={a.body.src} alt="" draggable={false} decoding="async" className={styles.part} style={boxStyle(a.body, within)} />
    </>
  );
  const wing = (
    <>
      {GHOSTS.map((_, i) => ghost(i + 1))}
      {/* The wing and its paper move as one. */}
      <span ref={setWing(0)} className={styles.wing} style={{ ...boxStyle(a.wing, within), transformOrigin: wingOrigin }}>
        {"wingFill" in a ? fill(a.wingFill, a.wing) : null}
        {/* eslint-disable-next-line @next/next/no-img-element -- static artwork layer from public/ */}
        <img src={a.wing.src} alt="" draggable={false} decoding="async" className={styles.part} style={{ left: 0, top: 0, width: "100%", height: "100%" }} />
      </span>
    </>
  );
  return a.wingBehind ? (
    <>
      {wing}
      {body}
    </>
  ) : (
    <>
      {body}
      {wing}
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

/** Wings folded exactly as drawn. */
export function restWings(wings: WingRefs) {
  wings.forEach((w, i) => {
    if (!w) return;
    w.style.transform = "none";
    if (i > 0) w.style.opacity = "0";
  });
}
