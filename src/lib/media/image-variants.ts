/**
 * Responsive image sizes served by /media/<key>?w=<width>&q=<quality>
 * (shared by the next/image loader and the media route; no I/O, safe in the
 * browser bundle).
 *
 * Only these widths and qualities are produced, so the number of variants
 * per image (and the work and CDN cache they need) stays bounded.
 */

/**
 * next/image's imageSizes + deviceSizes. deviceSizes (next.config.ts) adds
 * 1440 to Next's defaults: a 1366–1440px laptop at 1x then gets a 1440px hero
 * instead of the 1920px file (about 40% fewer bytes). 1536 likewise serves
 * 768px tablets at 2x (iPad portrait), which otherwise jumped to 1920px.
 */
export const IMAGE_DEVICE_SIZES = [640, 750, 828, 1080, 1200, 1440, 1536, 1920, 2048, 3840] as const;
export const IMAGE_WIDTHS = [16, 32, 48, 64, 96, 128, 256, 384, ...IMAGE_DEVICE_SIZES] as const;

/** Qualities in use on the site (50, 55, 75, 80) with room either side. */
export const IMAGE_QUALITIES = [50, 55, 60, 65, 70, 75, 80, 85, 90] as const;

export const DEFAULT_IMAGE_QUALITY = 75;

/** Smallest allowed width that is at least `width` (the largest one beyond it). */
export function snapWidth(width: number): number {
  return IMAGE_WIDTHS.find((w) => w >= width) ?? IMAGE_WIDTHS[IMAGE_WIDTHS.length - 1];
}

/** The allowed quality closest to `quality`. */
export function snapQuality(quality: number | undefined): number {
  const q = quality ?? DEFAULT_IMAGE_QUALITY;
  return IMAGE_QUALITIES.reduce((best, c) => (Math.abs(c - q) < Math.abs(best - q) ? c : best), IMAGE_QUALITIES[0]);
}

/** Splits a `sizes` list on its top-level commas (min(), calc() and media conditions keep theirs). */
function splitTopLevel(list: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < list.length; i++) {
    const c = list[i];
    if (c === "(") depth++;
    else if (c === ")") depth--;
    else if (c === "," && depth === 0) {
      out.push(list.slice(start, i).trim());
      start = i + 1;
    }
  }
  out.push(list.slice(start).trim());
  return out.filter(Boolean);
}

/** One `sizes` entry as [media condition or "", length] (pure). */
function splitSizesEntry(entry: string): [string, string] {
  if (!entry.startsWith("(") && !/^not\s/i.test(entry)) return ["", entry];
  // Walk the condition: parenthesised groups joined by and / or / not; whatever follows is the length.
  let i = 0;
  for (;;) {
    while (entry[i] === " ") i++;
    const kw = /^(and|or|not)\s/i.exec(entry.slice(i));
    if (kw) {
      i += kw[0].length;
      continue;
    }
    if (entry[i] !== "(") break;
    let depth = 0;
    do {
      if (entry[i] === "(") depth++;
      else if (entry[i] === ")") depth--;
      i++;
    } while (depth > 0 && i < entry.length);
  }
  return [entry.slice(0, i).trim(), entry.slice(i).trim()];
}

/**
 * Caps the pixel density an image is fetched at to about 2×, by adding
 * resolution conditions to its `sizes` (pure).
 *
 * Phones are 2.6–3.5× screens, so a card 338 CSS px wide asked for the
 * 1080px file (90–130 KB) where the 750px one (~55 KB) looks the same at a
 * phone's viewing distance: photographs gain nothing visible past ~2×. Each
 * entry is repeated for ≥2.75× screens (×2/3) and ≥2.25× screens (×0.8),
 * ahead of the original, so the order of the conditions is unchanged.
 * Browsers without resolution media queries skip the new entries and fetch
 * exactly as before. For card-sized images only: hero and product-page
 * photos keep the full density.
 */
export function capDensity(sizes: string): string {
  return splitTopLevel(sizes)
    .flatMap((entry) => {
      const [cond, length] = splitSizesEntry(entry);
      if (!length) return [entry];
      // "and" cannot be mixed with a bare "or" / leading "not": such a condition is grouped first.
      const base = /^not\s|\sor\s/i.test(cond) ? `(${cond})` : cond;
      const when = (res: string) => (base ? `${base} and ${res}` : res);
      return [`${when("(min-resolution: 2.75dppx)")} calc(${length} * 0.667)`, `${when("(min-resolution: 2.25dppx)")} calc(${length} * 0.8)`, entry];
    })
    .join(", ");
}

/** Extensions the media route can resize (videos and anything else are served as stored). */
export const RESIZABLE_IMAGE = /\.(jpe?g|png|webp)$/i;

export type VariantRequest = { kind: "original" } | { kind: "variant"; width: number; quality: number } | { kind: "invalid" };

/**
 * Reads ?w= / ?q= of a media request (pure). No `w`: the stored file as is.
 * Widths and qualities outside the allowed lists are rejected, so the
 * cache cannot be flooded with arbitrary sizes.
 */
export function parseVariantRequest(params: URLSearchParams): VariantRequest {
  const w = params.get("w");
  const q = params.get("q");
  if (w === null) return q === null ? { kind: "original" } : { kind: "invalid" };
  const width = Number(w);
  const quality = q === null ? DEFAULT_IMAGE_QUALITY : Number(q);
  if (!(IMAGE_WIDTHS as readonly number[]).includes(width) || !(IMAGE_QUALITIES as readonly number[]).includes(quality)) return { kind: "invalid" };
  return { kind: "variant", width, quality };
}
