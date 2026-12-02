import { getImageProps } from "next/image";
import { BRAND_ASSETS, getAssetUrl } from "@/lib/assets";
import { HummingbirdArt } from "./HummingbirdArt";

/**
 * Signature hummingbird (Server Component wrapper): resolves the official
 * logo's responsive URLs through the site's own image loader (the same file
 * the header shows, so it is usually already cached) and hands them to the
 * client animation. `sizes` should describe the rendered width of the WHOLE
 * logo image, which is ~1.37× the signature's own width (see WINDOW).
 */
export function HummingbirdSignature({ className, sizes = "(min-width: 640px) 360px, 300px" }: { className?: string; sizes?: string }) {
  const logo = BRAND_ASSETS.logo;
  const { props } = getImageProps({ src: getAssetUrl(logo.key), alt: "", width: logo.width, height: logo.height, quality: 85, sizes });
  return <HummingbirdArt image={{ src: props.src, srcSet: props.srcSet, sizes: props.sizes }} className={className} />;
}
