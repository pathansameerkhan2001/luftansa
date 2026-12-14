/**
 * Rendered widths of the product page's main photograph (shared by the
 * gallery and the Problems / Solution visual, which is a server component and
 * so cannot import constants from the "use client" gallery module).
 *
 * Full width minus the page padding on phones, 600px on tablets, 660px from
 * 1024px up: the desktop frame is a square of 656px at 1366, 1440 and 1920px
 * wide (measured), so "600px" there fetched the 640px file and stretched it
 * ~3% past its pixels (slightly soft). 660px fetches the 750px file at 1x and
 * the 1440px one at 2x instead of jumping to 1920px.
 *
 * Any other image of the same photo that uses these sizes (and the default
 * quality) resolves to the very same /media URL, so the browser reuses the
 * file it already downloaded for the gallery instead of fetching another one.
 */
export const PRODUCT_MAIN_PHOTO_SIZES = "(min-width: 1024px) 660px, (min-width: 640px) 600px, calc(100vw - 2rem)";
