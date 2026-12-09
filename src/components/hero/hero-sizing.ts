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

/**
 * Dedicated mobile image box: shown whole at its exact natural aspect ratio
 * (no dark letterboxing or cropping; uploading a 3:4 portrait mobile image
 * produces ~500px height at 375px width).
 */
export function heroWholePhoneBoxAspect(imageAspect: number): number {
  if (!Number.isFinite(imageAspect) || imageAspect <= 0) return imageAspect;
  return imageAspect;
}
