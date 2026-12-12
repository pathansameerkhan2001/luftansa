import type { CSSProperties, ReactNode } from "react";
import { COMPOSITIONS, type Composition, type CompositionId, type Part } from "./compositions";
import { budShape, cubicAt, leafShape, petalShape, r1, seeded, sepalShapes, stemCurve, taperedStem } from "./geometry";

/**
 * A living botanical branch: green leaves, white flowers with yellow centres,
 * buds and a woody stem, drawn as inline SVG (crisp at any size, no image
 * requests, no client JavaScript).
 *
 * The movement is layered (see .botanical in globals.css): the whole branch
 * sways about the corner it grows from; inside it, every side sprig flexes at
 * its joint and every leaf, flower and bud turns a little about its own stem,
 * each with its own amplitude, period and phase, so nothing moves in step. A
 * soft shadow drifts with the branch like shifting light. All of it runs only
 * under prefers-reduced-motion: no-preference; otherwise the branch is still.
 */

const LEAF_TONES = [
  ["#4b6a21", "#6a8a2e", "#8ba746"], // mature
  ["#6c8c2b", "#8fac42", "#b0c55f"], // young, lighter
  ["#3d5a1b", "#587826", "#789637"], // shaded, deeper
] as const;

type Ctx = { id: string; rand: () => number; tempo: number; silhouette: boolean };
type Curve = ReturnType<typeof stemCurve>;

/** Per-part sway: amplitude (deg), period and a phase offset (a negative delay). */
function sway(ctx: Ctx, amplitude: number, period: number): CSSProperties {
  const d = period * ctx.tempo;
  return { "--a": r1(amplitude), "--d": `${r1(d)}s`, "--o": `${-r1(ctx.rand() * d)}s` } as CSSProperties;
}

function placeOn(curve: Curve, part: Part): string {
  const p = cubicAt(curve, part.at);
  return `translate(${r1(p.x)} ${r1(p.y)}) rotate(${r1(p.angle + part.side * part.ang)})`;
}

function Leaf({ part, ctx }: { part: Extract<Part, { k: "leaf" }>; ctx: Ctx }) {
  const { len } = part;
  const petiole = len * 0.12;
  const shape = leafShape(len, len * 0.38, (part.side || 1) * -0.05 * len);
  const stalk = <path d={`M0 0L${r1(petiole)} 0`} stroke={ctx.silhouette ? "currentColor" : "#5c6b28"} strokeWidth={r1(Math.max(0.6, len * 0.035))} strokeLinecap="round" />;
  if (ctx.silhouette) {
    return (
      <>
        {stalk}
        <path d={shape.outline} transform={`translate(${r1(petiole)} 0)`} fill="currentColor" />
      </>
    );
  }
  // Smaller leaves flutter a little more and a little faster.
  const small = 1 - Math.min(len, 60) / 60;
  return (
    <g className="bt-flex" style={sway(ctx, 2.2 + 3.2 * small + ctx.rand() * 1.2, 3.8 + ctx.rand() * 2.6)}>
      {stalk}
      <g transform={`translate(${r1(petiole)} 0)`}>
        <path d={shape.outline} fill={`url(#${ctx.id}-leaf${part.tone ?? 0})`} stroke="#33471a" strokeOpacity="0.4" strokeWidth="0.5" />
        <path d={shape.lowerHalf} fill="#1d2b09" fillOpacity="0.16" />
        <path d={shape.veins} fill="none" stroke="#d3df98" strokeOpacity="0.32" strokeWidth="0.45" strokeLinecap="round" />
        <path d={shape.midrib} fill="none" stroke="#dbe4a8" strokeOpacity="0.62" strokeWidth="0.8" strokeLinecap="round" />
      </g>
    </g>
  );
}

function Pedicel({ len, width, ctx }: { len: number; width: number; ctx: Ctx }) {
  return (
    <path
      d={`M0 0Q${r1(len / 2)} ${r1(-len * 0.08)} ${r1(len)} 0`}
      fill="none"
      stroke={ctx.silhouette ? "currentColor" : "#7b8a3a"}
      strokeWidth={r1(width)}
      strokeLinecap="round"
    />
  );
}

function Flower({ part, ctx }: { part: Extract<Part, { k: "flower" }>; ctx: Ctx }) {
  const { size, ped } = part;
  const tilt = part.tilt ?? 1;
  const stalk = <Pedicel len={ped} width={Math.max(0.7, size * 0.06)} ctx={ctx} />;
  if (ctx.silhouette) {
    return (
      <>
        {stalk}
        <ellipse cx={r1(ped)} cy="0" rx={r1(size * 0.95 * tilt)} ry={r1(size * 0.95)} fill="currentColor" />
      </>
    );
  }
  const motion = sway(ctx, 1.5 + ctx.rand() * 1.1, 5.2 + ctx.rand() * 2.2);
  const a0 = ctx.rand() * 72;
  const petals = Array.from({ length: 5 }, (_, i) => ({
    angle: r1(a0 + i * 72 + (ctx.rand() - 0.5) * 12),
    len: size * (0.94 + ctx.rand() * 0.12),
  }));
  const stamens = Array.from({ length: 9 }, (_, j) => {
    const t = ((j * 40 + ctx.rand() * 14) * Math.PI) / 180;
    const reach = size * (0.27 + ctx.rand() * 0.09);
    return { x: r1(Math.cos(t) * reach), y: r1(Math.sin(t) * reach), x0: r1(Math.cos(t) * size * 0.08), y0: r1(Math.sin(t) * size * 0.08) };
  });
  const width = size * 0.68;
  return (
    <g className="bt-flex" style={motion}>
      {stalk}
      {/* Foreshortened along the stalk: the flower faces a little away, as real blossoms do. */}
      <g transform={`translate(${r1(ped)} 0) scale(${tilt} 1)`}>
        {petals.map((p, i) => (
          <path key={`s${i}`} d={petalShape(p.len, width)} transform={`rotate(${r1(p.angle + 4)})`} fill="#6f6446" fillOpacity="0.2" />
        ))}
        {petals.map((p, i) => (
          <g key={i} transform={`rotate(${p.angle})`}>
            <path d={petalShape(p.len, width)} fill={`url(#${ctx.id}-petal)`} stroke="#c7bf9c" strokeOpacity="0.75" strokeWidth="0.45" />
            <path d={`M${r1(p.len * 0.16)} 0Q${r1(p.len * 0.5)} ${r1(width * 0.04)} ${r1(p.len * 0.74)} ${r1(width * 0.02)}`} fill="none" stroke="#d8d2b6" strokeOpacity="0.6" strokeWidth="0.4" />
          </g>
        ))}
        <circle r={r1(size * 0.2)} fill={`url(#${ctx.id}-eye)`} />
        {stamens.map((s, i) => (
          <g key={`t${i}`}>
            <path d={`M${s.x0} ${s.y0}L${s.x} ${s.y}`} stroke="#cdb548" strokeWidth="0.45" />
            <circle cx={s.x} cy={s.y} r={r1(Math.max(0.5, size * 0.052))} fill="#e2a92a" stroke="#a8781a" strokeWidth="0.2" />
          </g>
        ))}
        <circle r={r1(size * 0.065)} fill="#9fb04a" />
      </g>
    </g>
  );
}

function Bud({ part, ctx }: { part: Extract<Part, { k: "bud" }>; ctx: Ctx }) {
  const { size, ped } = part;
  const len = size * 1.7;
  const stalk = <Pedicel len={ped} width={Math.max(0.6, size * 0.09)} ctx={ctx} />;
  if (ctx.silhouette) {
    return (
      <>
        {stalk}
        <path d={budShape(len, size * 0.55)} transform={`translate(${r1(ped)} 0)`} fill="currentColor" />
      </>
    );
  }
  return (
    <g className="bt-flex" style={sway(ctx, 2.8 + ctx.rand() * 2, 3.2 + ctx.rand() * 1.6)}>
      {stalk}
      <g transform={`translate(${r1(ped)} 0)`}>
        <path d={budShape(len, size * 0.55)} fill={`url(#${ctx.id}-bud)`} stroke="#bfb68f" strokeOpacity="0.7" strokeWidth="0.4" />
        <path d={sepalShapes(len, size * 0.6)} fill="#6d8a2c" />
      </g>
    </g>
  );
}

/** A stem's parts in natural stacking order: leaves tucked under it, flowers on top. */
function StemParts({ curve, body, kids, ctx }: { curve: Curve; body: ReactNode; kids: Part[]; ctx: Ctx }) {
  const order: Part["k"][] = ["leaf", "stem", "bud", "flower"];
  const placed = (k: Part["k"]) =>
    kids
      .map((part, i) => ({ part, i }))
      .filter(({ part }) => part.k === k)
      .map(({ part, i }) => (
        <g key={`${k}${i}`} transform={placeOn(curve, part)}>
          {part.k === "leaf" ? <Leaf part={part} ctx={ctx} /> : null}
          {part.k === "flower" ? <Flower part={part} ctx={ctx} /> : null}
          {part.k === "bud" ? <Bud part={part} ctx={ctx} /> : null}
          {part.k === "stem" ? <Sprig part={part} ctx={ctx} /> : null}
        </g>
      ));
  return (
    <>
      {placed(order[0])}
      {body}
      {order.slice(1).map((k) => placed(k))}
    </>
  );
}

function Sprig({ part, ctx }: { part: Extract<Part, { k: "stem" }>; ctx: Ctx }) {
  const curve = stemCurve(part.len, part.bend);
  const body = <path d={taperedStem(curve, part.w0, part.w1)} fill={ctx.silhouette ? "currentColor" : `url(#${ctx.id}-twig)`} />;
  const parts = <StemParts curve={curve} body={body} kids={part.kids} ctx={ctx} />;
  if (ctx.silhouette) return parts;
  return (
    <g className="bt-flex" style={sway(ctx, 1.1 + ctx.rand() * 0.8, 6.6 + ctx.rand() * 2.4)}>
      {parts}
    </g>
  );
}

function Plant({ c, ctx }: { c: Composition; ctx: Ctx }) {
  const { root } = c;
  const curve = stemCurve(root.len, root.bend);
  const [p0, p1, p2, p3] = curve;
  const body = (
    <>
      <path d={taperedStem(curve, root.w0, root.w1, 22)} fill={ctx.silhouette ? "currentColor" : `url(#${ctx.id}-bark)`} />
      {ctx.silhouette ? null : (
        // Light catching the top of the bark.
        <path
          d={`M${p0.join(" ")}C${p1.join(" ")} ${p2.join(" ")} ${p3.join(" ")}`}
          transform={`translate(0 ${r1(-root.w0 * 0.18)})`}
          fill="none"
          stroke="#c2a479"
          strokeOpacity="0.35"
          strokeWidth={r1(root.w0 * 0.16)}
          strokeLinecap="round"
        />
      )}
    </>
  );
  const plant = (
    <g transform={`translate(${root.x} ${root.y}) rotate(${root.rot})`}>
      <StemParts curve={curve} body={body} kids={root.kids} ctx={ctx} />
    </g>
  );
  return c.mirror ? <g transform={`translate(${c.size[0]} 0) scale(-1 1)`}>{plant}</g> : plant;
}

function Gradients({ id }: { id: string }) {
  return (
    <defs>
      {LEAF_TONES.map(([base, mid, tip], i) => (
        <linearGradient key={i} id={`${id}-leaf${i}`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor={base} />
          <stop offset="0.55" stopColor={mid} />
          <stop offset="1" stopColor={tip} />
        </linearGradient>
      ))}
      <linearGradient id={`${id}-petal`} x1="0" y1="0" x2="1" y2="0">
        <stop offset="0" stopColor="#c8cf9c" />
        <stop offset="0.2" stopColor="#ebebd6" />
        <stop offset="0.48" stopColor="#faf9f1" />
        <stop offset="1" stopColor="#fffefb" />
      </linearGradient>
      <radialGradient id={`${id}-eye`}>
        <stop offset="0" stopColor="#f1e27a" />
        <stop offset="0.6" stopColor="#d3bf45" />
        <stop offset="1" stopColor="#a7a23e" />
      </radialGradient>
      <linearGradient id={`${id}-bud`} x1="0" y1="0" x2="1" y2="0">
        <stop offset="0" stopColor="#b9c98a" />
        <stop offset="0.32" stopColor="#ecebd5" />
        <stop offset="1" stopColor="#fffdf7" />
      </linearGradient>
      {/* Bark: woody at the base, greening towards the young tip. */}
      <linearGradient id={`${id}-bark`} x1="0" y1="0" x2="1" y2="0">
        <stop offset="0" stopColor="#634528" />
        <stop offset="0.55" stopColor="#87663f" />
        <stop offset="1" stopColor="#7f8a3c" />
      </linearGradient>
      <linearGradient id={`${id}-twig`} x1="0" y1="0" x2="1" y2="0">
        <stop offset="0" stopColor="#7d5d39" />
        <stop offset="1" stopColor="#7b8b3b" />
      </linearGradient>
    </defs>
  );
}

export function LivingBotanical({ composition, className = "" }: { composition: CompositionId; className?: string }) {
  const c: Composition = COMPOSITIONS[composition];
  const [w, h] = c.size;
  const id = `bt-${composition}`;
  const viewBox = `0 0 ${w} ${h}`;
  const style = {
    aspectRatio: `${w} / ${h}`,
    "--bt-sway": `${c.sway}s`,
    "--bt-origin": c.mirror ? "100% 0" : "0 0",
  } as CSSProperties;
  return (
    <div aria-hidden="true" data-botanical={composition} className={`botanical pointer-events-none absolute select-none ${className}`} style={style}>
      <svg className="botanical-shadow" viewBox={viewBox} focusable="false">
        <defs>
          <filter id={`${id}-soft`} x="-15%" y="-15%" width="130%" height="130%">
            <feGaussianBlur stdDeviation="3.2" />
          </filter>
        </defs>
        {/* Light from the upper left: the shadow falls down and to the right. */}
        <g filter={`url(#${id}-soft)`} transform="translate(6 9)">
          <Plant c={c} ctx={{ id, rand: seeded(c.seed), tempo: c.tempo, silhouette: true }} />
        </g>
      </svg>
      <svg className="botanical-art" viewBox={viewBox} focusable="false">
        <Gradients id={id} />
        <Plant c={c} ctx={{ id, rand: seeded(c.seed), tempo: c.tempo, silhouette: false }} />
      </svg>
    </div>
  );
}
