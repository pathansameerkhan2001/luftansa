/**
 * Hero sizing (pure; shared by the storefront hero, the admin hints and tests).
 *
 * HEIGHT: set by the administrator per kind of screen (Admin → Hero → Hero
 * height; src/lib/cms/modules/hero-height.ts). The box height is reserved by
 * CSS from those numbers before anything loads, so there is no layout shift:
 *
 *   phones   (< 640px)      --hh-m
 *   tablets  (640–1023px)   --hh-t
 *   desktop  (≥ 1024px)     --hh-d
 *
 * FIT: every hero image (Hero Section and Hero Slides, desktop and mobile
 * images alike) fills that box with object-fit: cover around the admin's focal
 * point, within safe limits, and is never stretched (HERO_FIT_VARS.bounded):
 *
 *   - at most HERO_MAX_SIDE_TRIM of the image's width is trimmed (left + right);
 *   - at most HERO_MAX_VERTICAL_TRIM of its height is trimmed (top + bottom);
 *   - when filling the box would need more, the whole image is shown at the
 *     largest size within those limits, centred, and a soft blurred copy of
 *     itself (the backdrop) fills the rest, so nothing important is cut.
 *
 * PHONES are the exception: a phone hero is tall and narrow (e.g. 390×500),
 * so a landscape image within those limits would be a thin strip in a tall
 * blurred box. On phones the image (the mobile image, or the desktop image when
 * there is none) therefore always covers the box around the MOBILE focal point
 * (HERO_FIT_VARS.coverOnPhones), and the admin is told how much of it stays
 * visible (heroFitAdvice) and when a portrait mobile image would show more.
 *
 * Inside the box (W × H = 100cqw × 100cqh) an image of aspect ratio `a` is
 *   width  = min(W, H · a / verticalKeep)
 *   height = min(H, W / (a · sideKeep))
 * which is pure CSS (container query units), so it holds at every width,
 * including the admin preview frames.
 */
import type { HeroHeight } from "@/lib/cms/modules/hero-height";
// Not the hero-height module itself: it builds zod schemas and this file is used by browser components.
import { HERO_DEVICE_WIDTHS, type HeroDevice } from "@/lib/cms/breakpoints";

/** Most of the image's width that may be trimmed (left + right) around the focal point. */
export const HERO_MAX_SIDE_TRIM = 0.4;
/** Most of the image's height that may be trimmed (top + bottom) around the focal point. */
export const HERO_MAX_VERTICAL_TRIM = 0.25;
const SIDE_KEEP = 1 - HERO_MAX_SIDE_TRIM;
const VERTICAL_KEEP = 1 - HERO_MAX_VERTICAL_TRIM;

/** Box height classes: the admin's heights, per breakpoint, from CSS variables set by heroHeightStyle. */
export const HERO_BOX_HEIGHT = "h-[var(--hh-m)] sm:h-[var(--hh-t)] lg:h-[var(--hh-d)]";

/** CSS variables for HERO_BOX_HEIGHT. */
export function heroHeightStyle(h: HeroHeight): Record<"--hh-m" | "--hh-t" | "--hh-d", string> {
  return { "--hh-m": `${h.mobile}px`, "--hh-t": `${h.tablet}px`, "--hh-d": `${h.desktop}px` };
}

/**
 * CSS for a fitted <img> of known aspect ratio (--fa), with the share of its
 * width (--fsk) and height (--fvk) that must stay visible (set by HERO_FIT_VARS).
 * Longhands only: next/image's fill style sets left/top/right/bottom, and a later `inset` would reset them.
 */
export const HERO_FIT_STYLE = {
  position: "absolute",
  left: "50%",
  top: "50%",
  right: "auto",
  bottom: "auto",
  transform: "translate(-50%, -50%)",
  width: "min(100cqw, calc(100cqh * var(--fa) / var(--fvk)))",
  height: "min(100cqh, calc(100cqw / (var(--fa) * var(--fsk))))",
  maxWidth: "none",
  objectFit: "cover",
} as const;

/**
 * Tailwind classes setting --fsk / --fvk (literal class names: Tailwind only
 * generates classes it can read in the source; hero-features.test.ts checks
 * they match the constants above).
 *   bounded        the safe limits (an image shown only on tablets and desktops);
 *   coverOnPhones  any image phones show: full cover on phones, safe limits on wider screens.
 */
export const HERO_FIT_VARS = {
  bounded: "[--fsk:0.6] [--fvk:0.75]",
  coverOnPhones: "[--fsk:0.01] [--fvk:0.01] sm:[--fsk:0.6] sm:[--fvk:0.75]",
} as const;

/** Displayed size of an image of aspect `a` in a W × H box (the same formula as HERO_FIT_STYLE). */
export function heroFitSize(a: number, box: { width: number; height: number }) {
  return {
    width: Math.min(box.width, (box.height * a) / VERTICAL_KEEP),
    height: Math.min(box.height, box.width / (a * SIDE_KEEP)),
  };
}

/** Whether an image of aspect `a` fills a W × H box completely (within the trim limits). */
export function heroFills(a: number, width: number, height: number): boolean {
  const box = width / height;
  return box >= a * SIDE_KEEP - 1e-9 && box <= a / VERTICAL_KEEP + 1e-9;
}

/**
 * For each kind of screen: whether the image may leave space somewhere in its
 * width range (so the blurred backdrop is needed there). Never on phones,
 * where the image always covers the box.
 */
export function heroBackdropNeed(a: number | undefined, h: HeroHeight): Record<HeroDevice, boolean> {
  const need = (device: HeroDevice) => {
    if (!a || device === "mobile") return false;
    const { min, max } = HERO_DEVICE_WIDTHS[device];
    return !heroFills(a, min, h[device]) || !heroFills(a, max, h[device]);
  };
  return { desktop: need("desktop"), tablet: need("tablet"), mobile: need("mobile") };
}

/**
 * Tailwind display classes showing a backdrop only on the screens that need it
 * (and that show this image: `on`). null = never needed, so never downloaded.
 */
export function heroBackdropClass(need: Record<HeroDevice, boolean>, on: "all" | "phone" | "wider" = "all"): string | null {
  const m = need.mobile && on !== "wider";
  const t = need.tablet && on !== "phone";
  const d = need.desktop && on !== "phone";
  if (!m && !t && !d) return null;
  return `${m ? "block" : "hidden"} ${t ? "sm:block" : "sm:hidden"} ${d ? "lg:block" : "lg:hidden"}`;
}

/**
 * Fit of an image at a device's typical width (for the admin's plain-language
 * hints): whether it fills the hero, its shown size, the heights that would make
 * it fill, and (for full cover) how much of the image stays visible.
 */
export function heroFitAdvice(a: number, device: HeroDevice, height: number, typicalWidth: number) {
  const box = typicalWidth / height;
  const visibleShare = Math.min(box / a, a / box);
  if (device === "mobile") {
    return { device, fills: true, cover: true, visibleShare, shown: { width: typicalWidth, height }, fillHeights: { min: 0, max: Infinity } };
  }
  const fills = heroFills(a, typicalWidth, height);
  const size = heroFitSize(a, { width: typicalWidth, height });
  // Heights between these make the image fill the typical width.
  const fillHeights = { min: Math.ceil((typicalWidth * VERTICAL_KEEP) / a), max: Math.floor(typicalWidth / (a * SIDE_KEEP)) };
  return { device, fills, cover: false, visibleShare, shown: { width: Math.round(size.width), height: Math.round(size.height) }, fillHeights };
}
