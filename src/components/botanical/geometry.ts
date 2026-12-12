/**
 * Shape builders for the living botanical art (LivingBotanical.tsx).
 *
 * Every part is drawn in its own local frame: its base (where it joins its
 * parent) at (0, 0) and its length along +x. The renderer places a part with
 * translate + rotate and animates an inner group that rotates about (0, 0),
 * so each leaf, flower, bud and sprig moves about its own joint.
 */

type Pt = readonly [number, number];
type Cubic = readonly [Pt, Pt, Pt, Pt];

/** One decimal place keeps the inline SVG small without visible error. */
const r1 = (n: number) => Math.round(n * 10) / 10;
const pt = (x: number, y: number) => `${r1(x)} ${r1(y)}`;

/** A stem's centre line: starts along +x and bows by `bend` (local +y). */
export function stemCurve(len: number, bend: number): Cubic {
  return [
    [0, 0],
    [len / 3, bend],
    [(2 * len) / 3, bend],
    [len, bend * 0.4],
  ];
}

export function cubicAt([p0, p1, p2, p3]: Cubic, t: number): { x: number; y: number; angle: number } {
  const u = 1 - t;
  const x = u * u * u * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t * t * t * p3[0];
  const y = u * u * u * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t * t * t * p3[1];
  const dx = 3 * u * u * (p1[0] - p0[0]) + 6 * u * t * (p2[0] - p1[0]) + 3 * t * t * (p3[0] - p2[0]);
  const dy = 3 * u * u * (p1[1] - p0[1]) + 6 * u * t * (p2[1] - p1[1]) + 3 * t * t * (p3[1] - p2[1]);
  return { x, y, angle: (Math.atan2(dy, dx) * 180) / Math.PI };
}

/** A woody stem that tapers from w0 to w1, with a rounded tip. */
export function taperedStem(curve: Cubic, w0: number, w1: number, steps = 14): string {
  const left: string[] = [];
  const right: string[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const { x, y, angle } = cubicAt(curve, t);
    const a = (angle * Math.PI) / 180;
    const hw = (w0 + (w1 - w0) * Math.pow(t, 0.8)) / 2;
    const nx = -Math.sin(a) * hw;
    const ny = Math.cos(a) * hw;
    left.push(pt(x + nx, y + ny));
    right.unshift(pt(x - nx, y - ny));
  }
  // Up one side, round the tip, back down the other.
  const tip = r1(w1 / 2);
  return `M${left.join("L")}A${tip} ${tip} 0 0 0 ${right.join("L")}Z`;
}

/** A broad ovate leaf (widest about a third of the way up, pointed tip), tip curling by `curl`. */
export function leafShape(len: number, hw: number, curl: number) {
  const c = curl;
  const outline =
    `M0 0C${pt(0.18 * len, -0.95 * hw)} ${pt(0.62 * len, -1.05 * hw + 0.2 * c)} ${pt(len, c)}` +
    `C${pt(0.64 * len, 1.0 * hw + 0.3 * c)} ${pt(0.2 * len, 0.9 * hw)} 0 0Z`;
  const midrib = `M0 0Q${pt(0.55 * len, 0.15 * c)} ${pt(len, c)}`;
  // The half below the midrib, a shade darker: the leaf is gently folded.
  const lowerHalf = `${midrib}C${pt(0.64 * len, 1.0 * hw + 0.3 * c)} ${pt(0.2 * len, 0.9 * hw)} 0 0Z`;
  const ribAt = (s: number) => {
    const u = 1 - s;
    return [2 * u * s * 0.55 * len + s * s * len, 2 * u * s * 0.15 * c + s * s * c] as const;
  };
  const width = (s: number) => hw * 0.98 * Math.sin(Math.PI * Math.pow(Math.min(s, 0.999), 0.78));
  let veins = "";
  for (const s of [0.2, 0.36, 0.52, 0.68]) {
    const [x, y] = ribAt(s);
    const e = Math.min(s + 0.15, 0.95);
    const [ex, ey] = ribAt(e);
    const w = width(e) * 0.72;
    veins += `M${pt(x, y)}Q${pt((x + ex) / 2, y - w * 0.55)} ${pt(ex, ey - w)}`;
    veins += `M${pt(x, y)}Q${pt((x + ex) / 2, y + w * 0.55)} ${pt(ex, ey + w)}`;
  }
  return { outline, midrib, lowerHalf, veins };
}

/** A rounded, slightly asymmetric jasmine-like petal, base at the flower's centre. */
export function petalShape(len: number, wid: number): string {
  return (
    `M0 0C${pt(0.15 * len, -0.32 * wid)} ${pt(0.55 * len, -0.62 * wid)} ${pt(0.86 * len, -0.5 * wid)}` +
    `C${pt(1.03 * len, -0.38 * wid)} ${pt(1.06 * len, 0.12 * wid)} ${pt(0.9 * len, 0.42 * wid)}` +
    `C${pt(0.62 * len, 0.66 * wid)} ${pt(0.18 * len, 0.34 * wid)} 0 0Z`
  );
}

/** A closed bud, pointing along +x from its base. */
export function budShape(len: number, wid: number): string {
  return (
    `M0 0C${pt(0.28 * len, -wid)} ${pt(0.92 * len, -0.62 * wid)} ${pt(len, 0)}` +
    `C${pt(0.92 * len, 0.62 * wid)} ${pt(0.28 * len, wid)} 0 0Z`
  );
}

/** Three small pointed sepals cupping a bud's base. */
export function sepalShapes(len: number, wid: number): string {
  const s = (dir: number) =>
    `M${pt(-0.04 * len, 0)}C${pt(0.1 * len, dir * wid * 0.9)} ${pt(0.3 * len, dir * wid * 0.75)} ${pt(0.42 * len, dir * wid * 0.35)}` +
    `C${pt(0.26 * len, dir * wid * 0.35)} ${pt(0.12 * len, dir * wid * 0.2)} ${pt(-0.04 * len, 0)}Z`;
  return s(-1) + s(1) + `M${pt(-0.04 * len, 0)}Q${pt(0.2 * len, -0.12 * wid)} ${pt(0.36 * len, 0)}Q${pt(0.2 * len, 0.12 * wid)} ${pt(-0.04 * len, 0)}Z`;
}

/** Deterministic pseudo-random numbers, so server output is stable. */
export function seeded(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export { r1 };
