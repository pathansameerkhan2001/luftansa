/**
 * Storefront route builders: the single place that decides which URLs exist.
 *
 * A builder is `null` while its page does not exist, so components never link
 * to a route that would 404. When the product detail page is created (e.g.
 * src/app/products/[slug]/page.tsx), set:
 *   export const PRODUCT_DETAIL_ROUTE = (slug: string) => `/products/${slug}`;
 * and likewise for collections. Every "Shop Now" / "Explore Collection" link
 * then switches on automatically.
 */
import { PRODUCTS } from "@/data/products";
import type { CollectionSlug } from "@/data/reels";

type RouteBuilder = ((slug: string) => string) | null;

/** Product detail page: src/app/products/[slug]/page.tsx */
export const PRODUCT_DETAIL_ROUTE: RouteBuilder = (slug) => `/products/${slug}`;

/** Collection listing page. Not built yet. */
export const COLLECTION_ROUTE: RouteBuilder = null;

/** About Us / Our Story page: src/app/our-story/page.tsx (Admin → Website → Our Story). */
export const ABOUT_ROUTE: string | null = "/our-story";

const PRODUCT_SLUGS = new Set(PRODUCTS.map((p) => p.slug));

/** URL of a product's detail page, or undefined if the page builder does not exist. */
export function productHref(slug: string | undefined): string | undefined {
  if (!slug || !PRODUCT_DETAIL_ROUTE) return undefined;
  return PRODUCT_DETAIL_ROUTE(slug);
}

/** URL of a collection page, or undefined if collection pages do not exist yet. */
export function collectionHref(slug: CollectionSlug | undefined): string | undefined {
  if (!slug || !COLLECTION_ROUTE) return undefined;
  return COLLECTION_ROUTE(slug);
}

/** True when `slug` is a real catalogue product (used to validate Reel data). */
export function isCatalogueProduct(slug: string): boolean {
  return PRODUCT_SLUGS.has(slug);
}

/** Checkout for the one product chosen with "Buy now" (src/lib/cart/buy-now-store.ts). */
export const BUY_NOW_HREF = "/checkout/buy-now";
