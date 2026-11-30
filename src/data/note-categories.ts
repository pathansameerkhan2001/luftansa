/**
 * Fragrance-note categories for the homepage "Explore by Notes" section.
 *
 * Images are Luftansa's own square ingredient compositions (no bottles, labels
 * or branding), shown whole (object-fit: contain). They are served from
 * public/images/notes/ as real responsive WebP variants (320–960 px) with
 * content-hashed names and a one-year immutable cache: regenerate them with
 * scripts/optimize-note-images.mjs. To serve one from S3 instead, set
 * `image.key` (an S3 key under "categories/").
 *
 * `href` opens the note family page (/notes/<slug>), which lists every
 * fragrance whose confirmed notes belong to the family
 * (src/lib/storefront/collection-pages.ts).
 *
 * Product-to-note assignments are NOT stored here; they must be added to the
 * catalogue (src/data/products.ts) only once confirmed.
 */
import { NOTE_IMAGE_VARIANTS } from "./note-images.generated";

export type NoteSlug = "citrus" | "woody" | "floral" | "oud" | "spicy" | "fruity";

export interface NoteCategoryImage {
  /** S3 object key (preferred once genuine photography exists). */
  key?: string;
  /** A file in /public or an absolute URL on an allowed host (next.config.ts). */
  src?: string;
  /** Real responsive variants (square), smallest first; `src` is the fallback. */
  variants?: readonly { src: string; width: number }[];
  alt: string;
  objectPosition?: string;
  credit?: { photographer: string; url: string };
}

export interface NoteCategory {
  slug: NoteSlug;
  /** Small label above the card title, e.g. "Citrus Notes". */
  label: string;
  title: string;
  description: string;
  image: NoteCategoryImage;
  /** Note family page. */
  href?: string;
}

/** A collection image from its generated variants (src/data/note-images.generated.ts). */
function noteImage(slug: keyof typeof NOTE_IMAGE_VARIANTS, alt: string): NoteCategoryImage {
  const { hash, widths } = NOTE_IMAGE_VARIANTS[slug];
  const url = (w: number) => `/images/notes/${slug}-${hash}-${w}.webp`;
  return { src: url(640), variants: widths.map((width) => ({ src: url(width), width })), alt };
}

export const NOTE_CATEGORIES: readonly NoteCategory[] = [
  {
    slug: "citrus",
    href: "/notes/citrus",
    label: "Citrus Notes",
    title: "Citrus Collection",
    description: "Fresh, vibrant and energizing scents.",
    image: noteImage("citrus", "Lemon, blood orange, lime and bergamot with orange blossom and glossy leaves"),
  },
  {
    slug: "woody",
    href: "/notes/woody",
    label: "Woody Notes",
    title: "Woody Collection",
    description: "Warm, rich and earthy fragrances.",
    image: noteImage("woody", "Sandalwood blocks, cedar shavings, bark, vetiver roots and dried grasses"),
  },
  {
    slug: "floral",
    href: "/notes/floral",
    label: "Floral Notes",
    title: "Floral Collection",
    description: "Elegant, soft and timeless fragrances.",
    image: noteImage("floral", "A pink rose with white jasmine flowers, buds and green leaves"),
  },
  {
    slug: "oud",
    href: "/notes/oud",
    label: "Oud Notes",
    title: "Oud Collection",
    description: "Deep, luxurious and long-lasting scents.",
    image: noteImage("oud", "Dark agarwood pieces with a drop of amber resin and green leaves"),
  },
  {
    slug: "spicy",
    href: "/notes/spicy",
    label: "Spicy Notes",
    title: "Spicy Collection",
    description: "Bold, warm and captivating fragrances.",
    image: noteImage("spicy", "Cinnamon sticks, star anise, cardamom pods, cloves, peppercorns and saffron threads"),
  },
  {
    slug: "fruity",
    href: "/notes/fruity",
    label: "Fruity Notes",
    title: "Fruity Collection",
    description: "Juicy, sweet and playful scents.",
    image: noteImage("fruity", "A peach, a pear and green apple slices with raspberries, blueberries and mint"),
  },
];
