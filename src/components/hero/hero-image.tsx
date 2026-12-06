import { getImageProps, type ImageProps } from "next/image";

/** Hero images: full width, quality 80. */
export const HERO_SIZES = "100vw";
export const HERO_QUALITY = 80;

/**
 * next/image attributes for a hero image.
 *
 * The hero is the page's LCP element, so the image shown first gets
 * `fetchPriority="high"` (getImageProps' `priority` only makes it eager, it
 * does not raise the fetch priority). React then preloads a plain <img> at
 * high priority in the <head> by itself. Art-directed images inside <picture>
 * get no automatic preload: render <HeroPreload> next to them.
 * Other images (later slides) stay lazy and unprioritised.
 */
export function heroImageProps(src: string, alt: string, shape: { fill: true } | { width: number; height: number }, priority: boolean) {
  const { props } = getImageProps({ src, alt, ...shape, sizes: HERO_SIZES, quality: HERO_QUALITY, priority } as ImageProps);
  return priority ? { ...props, fetchPriority: "high" as const } : props;
}

/**
 * `<link rel="preload" fetchpriority="high">` for a prioritised art-directed
 * hero image, limited with `media` to the screens that show it (a phone never
 * preloads the desktop image, or the reverse). React hoists it into the
 * <head>. Rendered as an element rather than with ReactDOM.preload(): a
 * preload() call in a Server Component travels in the page's RSC payload, and
 * every other page that prefetches the homepage (the logo link) would then
 * download the hero image too.
 */
export function HeroPreload({ img, media }: { img: { src: string; srcSet?: string; sizes?: string; fetchPriority?: string }; media: string }) {
  if (img.fetchPriority !== "high") return null;
  return <link rel="preload" as="image" href={img.src} imageSrcSet={img.srcSet} imageSizes={img.sizes} media={media} fetchPriority="high" />;
}
