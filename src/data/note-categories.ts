/**
 * Fragrance-note categories for the homepage "Explore by Notes" section.
 *
 * Images are Luftansa's own square ingredient compositions (no bottles, labels
 * or branding), optimised to 800×800 WebP in public/images/notes/ and shown
 * whole (object-fit: contain). To serve one from S3 instead, set `image.key`
 * (an S3 key under "categories/").
 *
 * `href` opens the note family page (/notes/<slug>), which lists every
 * fragrance whose confirmed notes belong to the family
 * (src/lib/storefront/collection-pages.ts).
 *
 * Product-to-note assignments are NOT stored here; they must be added to the
 * catalogue (src/data/products.ts) only once confirmed.
 */
export type NoteSlug = "citrus" | "woody" | "floral" | "oud" | "spicy" | "fruity";

export interface NoteCategoryImage {
  /** S3 object key (preferred once genuine photography exists). */
  key?: string;
  /** A file in /public (e.g. /images/notes/citrus.webp) or an absolute URL on an allowed host (next.config.ts). */
  src?: string;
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

export const NOTE_CATEGORIES: readonly NoteCategory[] = [
  {
    slug: "citrus",
    href: "/notes/citrus",
    label: "Citrus Notes",
    title: "Citrus Collection",
    description: "Fresh, vibrant and energizing scents.",
    image: { src: "/images/notes/citrus.webp", alt: "Lemon, blood orange, lime and bergamot with orange blossom and glossy leaves" },
  },
  {
    slug: "woody",
    href: "/notes/woody",
    label: "Woody Notes",
    title: "Woody Collection",
    description: "Warm, rich and earthy fragrances.",
    image: { src: "/images/notes/woody.webp", alt: "Sandalwood blocks, cedar shavings, bark, vetiver roots and dried grasses" },
  },
  {
    slug: "floral",
    href: "/notes/floral",
    label: "Floral Notes",
    title: "Floral Collection",
    description: "Elegant, soft and timeless fragrances.",
    image: { src: "/images/notes/floral.webp", alt: "A pink rose with white jasmine flowers, buds and green leaves" },
  },
  {
    slug: "oud",
    href: "/notes/oud",
    label: "Oud Notes",
    title: "Oud Collection",
    description: "Deep, luxurious and long-lasting scents.",
    image: { src: "/images/notes/oud.webp", alt: "Dark agarwood pieces with a drop of amber resin and green leaves" },
  },
  {
    slug: "spicy",
    href: "/notes/spicy",
    label: "Spicy Notes",
    title: "Spicy Collection",
    description: "Bold, warm and captivating fragrances.",
    image: { src: "/images/notes/spicy.webp", alt: "Cinnamon sticks, star anise, cardamom pods, cloves, peppercorns and saffron threads" },
  },
  {
    slug: "fruity",
    href: "/notes/fruity",
    label: "Fruity Notes",
    title: "Fruity Collection",
    description: "Juicy, sweet and playful scents.",
    image: { src: "/images/notes/fruity.webp", alt: "A peach, a pear and green apple slices with raspberries, blueberries and mint" },
  },
];
