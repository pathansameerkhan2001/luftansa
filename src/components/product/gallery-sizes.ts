/**
 * Rendered widths of the product page's main photograph (shared by the
 * gallery and the Problems / Solution visual, which is a server component and
 * so cannot import constants from the "use client" gallery module).
 *
 * Full width minus the page padding on phones, at most 600px from tablets up
 * (the desktop frame is a square of ~500-660px). At 2x the 1200px /media
 * variant is used instead of jumping to 1920px.
 *
 * Any other image of the same photo that uses these sizes (and the default
 * quality) resolves to the very same /media URL, so the browser reuses the
 * file it already downloaded for the gallery instead of fetching another one.
 */
export const PRODUCT_MAIN_PHOTO_SIZES = "(min-width: 640px) 600px, calc(100vw - 2rem)";
