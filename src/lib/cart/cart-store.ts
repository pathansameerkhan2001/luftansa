/**
 * Shopping bag kept in the browser (localStorage), shared across tabs.
 *
 * It stores what the shopper chose (product, size, quantity) plus display
 * details. Prices here are only for display: the cart page, checkout and
 * order creation always re-price on the server (/api/checkout/*).
 */
import { useSyncExternalStore } from "react";
import { MAX_QTY } from "@/lib/storefront/quantity";

export interface CartLine {
  productId: string;
  variantId: string;
  name: string;
  sizeLabel: string;
  /** Display price at the time it was added; the server price is authoritative. */
  priceInr: number;
  quantity: number;
  maxQuantity?: number;
  image?: { src: string; alt: string };
}

const STORAGE_KEY = "luftansa:cart:v1";
const MAX_LINES = 20;
const EMPTY: readonly CartLine[] = Object.freeze([]);

let cache: readonly CartLine[] | null = null;
const listeners = new Set<() => void>();

const ID = /^[A-Za-z0-9_-]{1,64}$/;

/** Reads stored lines defensively (storage can be edited or outdated). */
export function sanitizeLines(raw: unknown): CartLine[] {
  if (!Array.isArray(raw)) return [];
  const out: CartLine[] = [];
  for (const l of raw) {
    if (!l || typeof l !== "object") continue;
    const line = l as Partial<CartLine>;
    if (!ID.test(String(line.productId)) || !ID.test(String(line.variantId))) continue;
    const quantity = Math.min(MAX_QTY, Math.max(1, Math.floor(Number(line.quantity) || 1)));
    out.push({
      productId: String(line.productId),
      variantId: String(line.variantId),
      name: String(line.name ?? line.productId).slice(0, 160),
      sizeLabel: String(line.sizeLabel ?? "").slice(0, 64),
      priceInr: Number.isFinite(line.priceInr) ? Number(line.priceInr) : 0,
      quantity,
      ...(typeof line.maxQuantity === "number" ? { maxQuantity: line.maxQuantity } : {}),
      ...(line.image && typeof line.image.src === "string" ? { image: { src: line.image.src, alt: String(line.image.alt ?? "") } } : {}),
    });
  }
  return out.slice(0, MAX_LINES);
}

function read(): readonly CartLine[] {
  if (cache) return cache;
  if (typeof window === "undefined") return EMPTY;
  try {
    cache = sanitizeLines(JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? "[]"));
  } catch {
    cache = [];
  }
  return cache;
}

function write(lines: CartLine[]): void {
  cache = lines.slice(0, MAX_LINES);
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(cache));
  } catch {
    // Storage full or blocked (private mode): the bag still works for this page view.
  }
  listeners.forEach((l) => l());
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  const onStorage = (e: StorageEvent) => {
    if (e.key !== STORAGE_KEY) return;
    cache = null;
    listener();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

const same = (l: CartLine, productId: string, variantId: string) => l.productId === productId && l.variantId === variantId;
export const capQuantity = (q: number, max?: number) => Math.max(1, Math.min(max ?? MAX_QTY, MAX_QTY, Math.floor(q)));

/** Current server facts for a line. */
export interface LineUpdate {
  productId: string;
  variantId: string;
  priceInr?: number;
  maxQuantity?: number;
}

/** The lines with server facts applied, or null when nothing changed. */
export function reconcileLines(lines: readonly CartLine[], updates: readonly LineUpdate[]): CartLine[] | null {
  let changed = false;
  const next = lines.map((l) => {
    const u = updates.find((x) => same(l, x.productId, x.variantId));
    if (!u) return l;
    const priceInr = u.priceInr ?? l.priceInr;
    const maxQuantity = u.maxQuantity ?? l.maxQuantity;
    if (priceInr === l.priceInr && maxQuantity === l.maxQuantity) return l;
    changed = true;
    return { ...l, priceInr, maxQuantity };
  });
  return changed ? next : null;
}

export const cart = {
  lines: read,
  add(line: Omit<CartLine, "quantity"> & { quantity?: number }): void {
    const lines = [...read()];
    const i = lines.findIndex((l) => same(l, line.productId, line.variantId));
    const max = line.maxQuantity;
    if (i >= 0) {
      lines[i] = { ...lines[i], ...line, quantity: capQuantity(lines[i].quantity + (line.quantity ?? 1), max) };
    } else {
      lines.push({ ...line, quantity: capQuantity(line.quantity ?? 1, max) });
    }
    write(lines);
  },
  /**
   * Best Sellers "Checkout": puts exactly this size and quantity in the bag (replacing that
   * line's quantity instead of adding to it, so repeated clicks never double
   * it). Other lines in the bag are kept.
   */
  put(line: Omit<CartLine, "quantity"> & { quantity?: number }): void {
    const lines = [...read()];
    const next = { ...line, quantity: capQuantity(line.quantity ?? 1, line.maxQuantity) };
    const i = lines.findIndex((l) => same(l, line.productId, line.variantId));
    if (i >= 0) lines[i] = next;
    else lines.push(next);
    write(lines);
  },
  setQuantity(productId: string, variantId: string, quantity: number): void {
    write(read().map((l) => (same(l, productId, variantId) ? { ...l, quantity: capQuantity(quantity, l.maxQuantity) } : l)));
  },
  /** Applies server facts (current price / available stock) to the stored lines. */
  reconcile(updates: readonly LineUpdate[]): void {
    const next = reconcileLines(read(), updates);
    if (next) write(next);
  },
  remove(productId: string, variantId: string): void {
    write(read().filter((l) => !same(l, productId, variantId)));
  },
  clear(): void {
    write([]);
  },
};

/** The bag's lines (empty during server rendering and before hydration). */
export function useCart(): readonly CartLine[] {
  return useSyncExternalStore(subscribe, read, () => EMPTY);
}

export function cartCount(lines: readonly CartLine[]): number {
  return lines.reduce((n, l) => n + l.quantity, 0);
}
