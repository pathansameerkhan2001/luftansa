import { InstagramIcon } from "@/components/social/BrandIcons";

/**
 * Instagram's mark for the Instagram sections (Reels, product-page help): the
 * shared brand glyph (src/components/social/BrandIcons.tsx), in Instagram's
 * gradient, or in currentColor with `mono`.
 */
export function InstagramGlyph({ className, mono = false }: { className?: string; mono?: boolean }) {
  return <InstagramIcon className={className} mono={mono} />;
}
