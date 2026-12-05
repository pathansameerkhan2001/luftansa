/**
 * Browser events for the cart / wishlist integration.
 *
 * Purchase controls dispatch these events; the shopping bag
 * (src/components/cart/CartBridge.tsx) subscribes to ADD_TO_CART_EVENT:
 *   window.addEventListener(ADD_TO_CART_EVENT, (e) => cart.add(e.detail));
 * Prices in these events are for display only; checkout re-prices on the server.
 */
export const ADD_TO_CART_EVENT = "luftansa:add-to-cart";
export const WISHLIST_EVENT = "luftansa:wishlist";

export interface AddToCartDetail {
  slug: string;
  name: string;
  optionId: string;
  optionLabel: string;
  /** Unit price. */
  priceInr: number;
  /** Defaults to 1. */
  quantity?: number;
  /** Highest quantity allowed for this size (stock / per-line limit). */
  maxQuantity?: number;
  /** Product photo for the bag. */
  image?: { src: string; alt: string };
}

export function dispatchAddToCart(detail: AddToCartDetail) {
  window.dispatchEvent(new CustomEvent<AddToCartDetail>(ADD_TO_CART_EVENT, { detail }));
}

export function dispatchWishlist(detail: { slug: string; name: string; wishlisted?: boolean }) {
  window.dispatchEvent(new CustomEvent(WISHLIST_EVENT, { detail }));
}
