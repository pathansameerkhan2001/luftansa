/**
 * Buy now: the one product, size and quantity a shopper is buying directly
 * from its product page (/checkout/buy-now), kept apart from the shopping bag
 * (./cart-store.ts) so neither ever changes the other.
 *
 * Kept in sessionStorage: it survives a refresh, going back and forward and a
 * return from a payment app, and each browser tab has its own (a second tab
 * can never swap the product being paid for). The price is for display only;
 * checkout re-prices and re-checks stock on the server.
 */
import { useSyncExternalStore } from "react";
import { capQuantity, reconcileLines, sanitizeLines, type CartLine, type LineUpdate } from "./cart-store";

const STORAGE_KEY = "luftansa:buy-now:v1";
const EMPTY: readonly CartLine[] = Object.freeze([]);

let cache: readonly CartLine[] | null = null;
const listeners = new Set<() => void>();

function read(): readonly CartLine[] {
  if (cache) return cache;
  if (typeof window === "undefined") return EMPTY;
  try {
    cache = sanitizeLines(JSON.parse(window.sessionStorage.getItem(STORAGE_KEY) ?? "[]")).slice(0, 1);
  } catch {
    cache = [];
  }
  return cache;
}

function write(lines: readonly CartLine[]): void {
  cache = lines;
  try {
    if (lines.length === 0) window.sessionStorage.removeItem(STORAGE_KEY);
    else window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(lines));
  } catch {
    // Storage blocked: the selection still works until the page is reloaded.
  }
  listeners.forEach((l) => l());
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

export const buyNow = {
  /** The selection as checkout lines: one line, or none. */
  lines: read,
  /** Replaces the selection (so repeated clicks never add up). */
  set(line: CartLine): void {
    write([{ ...line, quantity: capQuantity(line.quantity, line.maxQuantity) }]);
  },
  /** Applies server facts (current price / available stock). */
  reconcile(updates: readonly LineUpdate[]): void {
    const next = reconcileLines(read(), updates);
    if (next) write(next);
  },
  clear(): void {
    write([]);
  },
};

/** The buy-now selection (empty during server rendering and before hydration). */
export function useBuyNow(): readonly CartLine[] {
  return useSyncExternalStore(subscribe, read, () => EMPTY);
}
