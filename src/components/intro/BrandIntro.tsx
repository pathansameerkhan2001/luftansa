import { getImageProps } from "next/image";
import { BRAND_ASSETS, getAssetUrl } from "@/lib/assets";
import { BrandIntroOverlay } from "./BrandIntroOverlay";

/**
 * Brand intro (Server Component wrapper): resolves the official logo's
 * responsive URLs through the site's own image loader (/media resizing, never
 * /_next/image) and hands them to the client overlay. ~27KB WebP at 2-3x;
 * quality 85 keeps the black line edges crisp.
 */
export function BrandIntro() {
  const logo = BRAND_ASSETS.logo;
  const { props } = getImageProps({
    src: getAssetUrl(logo.key),
    alt: "",
    width: logo.width,
    height: logo.height,
    quality: 85,
    sizes: "(min-width: 640px) 340px, 64vw",
  });
  return <BrandIntroOverlay image={{ src: props.src, srcSet: props.srcSet, sizes: props.sizes, width: logo.width, height: logo.height }} />;
}
