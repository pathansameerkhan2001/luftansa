/**
 * Image-only hero sizing (pure; shared by the hero and its tests).
 *
 * A wide banner shown at its own shape is a thin strip on phones (a 2.67:1
 * banner is ~140px tall at 375px). The hero box is therefore taller than the
 * image, and the image fills it (object-fit: cover), trimming its SIDES only,
 * around the admin's focal point:
 *
 *   - at most MAX_SIDE_CROP of the image's width is trimmed (12.5% per side
 *     at a centred focal point), so the middle 75% (logo, bottles) is never cut;
 *   - the box is never narrower than MIN_BOX_ASPECT (no tall crops of
 *     square-ish images), and an image already narrower than that (e.g. a
 *     portrait mobile banner) is shown whole at its own shape;
 *   - nothing is ever trimmed from the top or bottom.
 *
 * Phones (below `sm`) get a moderately taller box (heroPhoneBoxAspect): up to
 * PHONE_MAX_SIDE_CROP of the width is trimmed, so the logo and bottles render
 * larger on a narrow screen. Tablets and desktop keep heroBoxAspect.
 *
 * On large screens the height is also capped by the viewport (HeroBanner),
 * which only trims less.
 */
export const MAX_SIDE_CROP = 0.25;
export const MIN_BOX_ASPECT = 1.25;
export const PHONE_MAX_SIDE_CROP = 0.35;

/** Width ÷ height of the hero box for an image of the given aspect ratio (width ÷ height). */
export function heroBoxAspect(imageAspect: number): number {
  if (!Number.isFinite(imageAspect) || imageAspect <= 0) return imageAspect;
  return Math.max(imageAspect * (1 - MAX_SIDE_CROP), Math.min(imageAspect, MIN_BOX_ASPECT));
}

/** Phone (below `sm`) box: as heroBoxAspect, trimming at most PHONE_MAX_SIDE_CROP of the width. */
export function heroPhoneBoxAspect(imageAspect: number): number {
  if (!Number.isFinite(imageAspect) || imageAspect <= 0) return imageAspect;
  return Math.max(imageAspect * (1 - PHONE_MAX_SIDE_CROP), Math.min(imageAspect, MIN_BOX_ASPECT));
}

/* ----------------------------------------------------------------------------
 * Universal image fit (every hero image, Hero Section and Hero Slides alike).
 *
 * Inside any hero box (W × H, known to CSS as 100cqw × 100cqh) an image of
 * aspect ratio `a` is sized as
 *
 *   width  = min(W, H · a / VERTICAL_KEEP)        object-fit: cover,
 *   height = min(H, W / (a · sideKeep))            object-position: focal point,
 *
 * and centred. So whatever the box and whatever the upload:
 *   - at most (1 − sideKeep) of the width is trimmed, around the focal point;
 *   - at most HERO_MAX_VERTICAL_TRIM of the height is trimmed, around the focal point;
 *   - beyond either limit the whole image is shown, and a soft blurred copy of
 *     itself (HeroBackdrop) fills the rest of the box: nothing important is cut,
 *     nothing is stretched, and the box (reserved by CSS) never changes size.
 * An image of the box's own shape simply fills it. This is pure CSS (container
 * query units), so it holds at every width, including the admin preview frames.
 * ------------------------------------------------------------------------- */

/** Most of the image's height that may be trimmed (top + bottom) around the focal point. */
export const HERO_MAX_VERTICAL_TRIM = 0.15;

/**
 * Share of the width kept, per breakpoint. Large screens (lg+) use a box 6%
 * taller than heroBoxAspect (see HeroBanner), so they keep 0.75 / 1.06 of the width.
 */
export const HERO_SIDE_KEEP = {
  phone: 1 - PHONE_MAX_SIDE_CROP,
  tablet: 1 - MAX_SIDE_CROP,
  desktop: (1 - MAX_SIDE_CROP) / 1.06,
} as const;

/** CSS for the fitted <img> (style object). Uses --fa (aspect), --fsk (side keep) and --fvk (vertical keep). */
export const HERO_FIT_STYLE = {
  // Longhands only: next/image's fill style sets left/top/right/bottom, and a later `inset` shorthand would reset them.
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
 * Tailwind classes setting --fsk / --fvk per breakpoint.
 *   cover: the default bounded cover (side trim per breakpoint, ≤15% vertical);
 *   whole: never trimmed (a dedicated mobile image: shown complete at its own shape).
 */
export const HERO_FIT_VARS = {
  // Literal class names (Tailwind only generates classes it can read in the source); hero-features.test.ts checks they match HERO_SIDE_KEEP / HERO_MAX_VERTICAL_TRIM.
  cover: "[--fvk:0.85] [--fsk:0.65] sm:[--fsk:0.75] lg:[--fsk:0.7075]",
  whole: "[--fvk:1] [--fsk:1]",
} as const;

/** Displayed size of an image of aspect `a` in a W × H box (the same formula as HERO_FIT_STYLE; for tests and the admin). */
export function heroFitSize(a: number, box: { width: number; height: number }, sideKeep: number, verticalKeep = 1 - HERO_MAX_VERTICAL_TRIM) {
  return {
    width: Math.min(box.width, (box.height * a) / verticalKeep),
    height: Math.min(box.height, box.width / (a * sideKeep)),
  };
}

/**
 * Whether a blurred backdrop may be needed behind an image (the image might not
 * fill its box at some width). Wide banners in a box made for them never need
 * one, so they never download it.
 */
export function heroNeedsBackdrop(imageAspect: number | undefined, boxImageAspect: number | undefined): boolean {
  if (!imageAspect || !boxImageAspect) return false;
  if (Math.abs(imageAspect / boxImageAspect - 1) > 0.02) return true;
  // Its own box: capped by the first screen on wider screens, which can leave side space for anything narrower than ~2:1.
  return imageAspect < 2.2;
}

/**
 * Dedicated mobile image box: shown whole at its exact natural aspect ratio
 * (no dark letterboxing or cropping; uploading a 3:4 portrait mobile image
 * produces ~500px height at 375px width).
 */
export function heroWholePhoneBoxAspect(imageAspect: number): number {
  if (!Number.isFinite(imageAspect) || imageAspect <= 0) return imageAspect;
  return imageAspect;
}

/**
 * Hero box height from its CSS variables (--hero-tp phones, --hero-t wider), shared by the Hero Section and Hero Slides.
 * Tablets: the box shape, at most the first screen below the header (never below 480px). Large screens: 6% taller, capped by the first screen (at most 1040px).
 */
export const HERO_BOX_HEIGHT =
  "h-[calc(100cqw/var(--hero-tp))] sm:h-[min(calc(100cqw/var(--hero-t)),max(calc(100svh-9.25rem),480px))] lg:h-[min(calc(106cqw/var(--hero-t)),calc(100svh-9.25rem),1040px)]";
