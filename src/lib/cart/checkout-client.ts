/**
 * Browser helpers for the bag and checkout pages: API calls, the Razorpay
 * Checkout script and the per-attempt checkout key. No secrets here: the
 * browser only ever sees the public key ID returned by the server.
 */
import type { Quote, StartCheckoutResult, VerifyResult } from "@/lib/orders/checkout";
import type { CustomerInput } from "@/lib/orders/schemas";
import type { CartLine } from "./cart-store";

export type { Quote };

export interface ApiError {
  error: string;
  message: string;
  fieldErrors?: Record<string, string>;
  quote?: Quote;
}

export class CheckoutApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly body: ApiError,
  ) {
    super(body.message);
  }
}

async function post<T>(path: string, body: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      cache: "no-store",
      credentials: "same-origin",
    });
  } catch {
    throw new CheckoutApiError(0, { error: "network_error", message: "We could not reach the server. Check your connection and try again." });
  }
  const data = (await res.json().catch(() => ({}))) as T & Partial<ApiError>;
  if (!res.ok) {
    throw new CheckoutApiError(res.status, {
      error: data.error ?? "server_error",
      message: data.message ?? "Something went wrong. Please try again.",
      fieldErrors: data.fieldErrors,
      quote: data.quote,
    });
  }
  return data;
}

export const cartItemsPayload = (lines: readonly CartLine[]) =>
  lines.map((l) => ({ productId: l.productId, variantId: l.variantId, quantity: l.quantity }));

export const api = {
  quote: (lines: readonly CartLine[]) => post<Quote>("/api/checkout/quote", { items: cartItemsPayload(lines) }),
  startOnline: (body: { idempotencyKey: string; customer: CustomerInput; items: ReturnType<typeof cartItemsPayload> }) =>
    post<StartCheckoutResult>("/api/checkout/orders", body),
  verify: (body: { orderId: string; idempotencyKey: string; razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string }) =>
    post<VerifyResult>("/api/checkout/verify", body),
  paymentEvent: (body: { orderId: string; idempotencyKey: string; kind: "dismissed" | "failed"; error?: Record<string, string | undefined> }) =>
    post<{ orderStatus: string }>("/api/checkout/payment-event", body),
};

/* ------------------------------------------------------------------------ */
/* Checkout attempt key (idempotency + access to the confirmation page)      */
/* ------------------------------------------------------------------------ */

/** What is being checked out: the shopping bag, or one product through "Buy now". */
export type CheckoutSource = "bag" | "buy-now";

/** One attempt per source, so a buy-now checkout never loses (or completes) the bag's own attempt. */
const ATTEMPT_KEY: Record<CheckoutSource, string> = {
  bag: "luftansa:checkout-attempt",
  "buy-now": "luftansa:checkout-attempt:buy-now",
};

function randomKey(): string {
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
}

/**
 * The same key for the same request (double clicks, retries after a network
 * error), a new key as soon as anything in the request changes.
 */
export function checkoutKeyFor(source: CheckoutSource, fingerprint: string, fresh = false): string {
  try {
    const stored = JSON.parse(sessionStorage.getItem(ATTEMPT_KEY[source]) ?? "null") as { fp?: string; key?: string } | null;
    if (!fresh && stored?.fp === fingerprint && stored.key) return stored.key;
    const key = randomKey();
    sessionStorage.setItem(ATTEMPT_KEY[source], JSON.stringify({ fp: fingerprint, key }));
    return key;
  } catch {
    return randomKey();
  }
}

export function currentCheckoutKey(source: CheckoutSource): string | undefined {
  try {
    return (JSON.parse(sessionStorage.getItem(ATTEMPT_KEY[source]) ?? "null") as { key?: string } | null)?.key;
  } catch {
    return undefined;
  }
}

export function forgetCheckoutKey(source: CheckoutSource): void {
  try {
    sessionStorage.removeItem(ATTEMPT_KEY[source]);
  } catch {
    /* ignore */
  }
}

/** `from=buy-now` only decides where "Try again" leads; order status always comes from the server. */
export function confirmationHref(orderId: string, key: string, source: CheckoutSource): string {
  return `/checkout/confirmation/${encodeURIComponent(orderId)}?k=${encodeURIComponent(key)}${source === "buy-now" ? "&from=buy-now" : ""}`;
}

/* ------------------------------------------------------------------------ */
/* Razorpay Standard Checkout                                                */
/* ------------------------------------------------------------------------ */

export interface RazorpaySuccess {
  razorpay_payment_id: string;
  razorpay_order_id: string;
  razorpay_signature: string;
}
export interface RazorpayFailure {
  error?: {
    code?: string;
    description?: string;
    source?: string;
    step?: string;
    reason?: string;
    metadata?: { order_id?: string; payment_id?: string };
  };
}
export interface RazorpayInstance {
  open(): void;
  on(event: "payment.failed", cb: (response: RazorpayFailure) => void): void;
}
type RazorpayConstructor = new (options: Record<string, unknown>) => RazorpayInstance;

declare global {
  interface Window {
    Razorpay?: RazorpayConstructor;
  }
}

const SCRIPT_SRC = "https://checkout.razorpay.com/v1/checkout.js";
let scriptPromise: Promise<RazorpayConstructor | null> | null = null;

/** Loads Razorpay's checkout.js once, on demand (only when the shopper pays). */
export function loadRazorpay(): Promise<RazorpayConstructor | null> {
  if (window.Razorpay) return Promise.resolve(window.Razorpay);
  if (scriptPromise) return scriptPromise;
  scriptPromise = new Promise((resolve) => {
    const script = document.createElement("script");
    script.src = SCRIPT_SRC;
    script.async = true;
    script.onload = () => resolve(window.Razorpay ?? null);
    script.onerror = () => {
      script.remove();
      scriptPromise = null;
      resolve(null);
    };
    document.body.appendChild(script);
  });
  return scriptPromise;
}
