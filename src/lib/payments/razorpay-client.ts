/**
 * Minimal Razorpay REST client (server-only use; no SDK dependency).
 * Basic auth with the key ID and secret; the secret never leaves the server
 * and is never included in errors or logs.
 */
import type { RazorpayConfig } from "./razorpay-config";

const API = "https://api.razorpay.com/v1";

export interface RazorpayOrder {
  id: string;
  amount: number;
  currency: string;
  receipt?: string | null;
  status: string;
}

export interface RazorpayPayment {
  id: string;
  order_id: string | null;
  amount: number;
  currency: string;
  /** created | authorized | captured | refunded | failed */
  status: string;
  method?: string;
  captured?: boolean;
  error_code?: string | null;
  error_description?: string | null;
  error_reason?: string | null;
}

export interface RazorpayApi {
  createOrder(input: { amount: number; currency: string; receipt: string; notes?: Record<string, string> }): Promise<RazorpayOrder>;
  fetchPayment(paymentId: string): Promise<RazorpayPayment>;
  capturePayment(paymentId: string, amount: number, currency: string): Promise<RazorpayPayment>;
}

export class RazorpayApiError extends Error {
  constructor(
    /** HTTP status from Razorpay; 0 = network error or timeout. */
    public readonly status: number,
    public readonly code: string,
    description: string,
    /** Mode of the key used (from the public key ID prefix). */
    public readonly mode: "test" | "live" = "test",
  ) {
    super(`Razorpay API error ${status} ${code}: ${description}`);
    this.name = "RazorpayApiError";
  }
}

export interface GatewayFailure {
  status: 502;
  code: "payment_gateway_error";
  message: string;
  /** Server log line: names the problem, never a secret or customer data. */
  log: string;
}

const GATEWAY_MESSAGE = "We could not reach our payment provider. You have not been charged. Please try again in a moment, or order on WhatsApp.";

/**
 * Maps a Razorpay API failure to a 502 response and a diagnostic log line.
 * Returns null for any other error. Nothing is charged in these cases: they
 * happen before the payment window opens, or while confirming a payment that
 * the webhook confirms independently.
 */
export function gatewayFailure(e: unknown): GatewayFailure | null {
  // Name check as well as instanceof: test runners can load this module twice.
  if (!(e instanceof RazorpayApiError) && (e as { name?: string } | null)?.name !== "RazorpayApiError") return null;
  const err = e as RazorpayApiError;
  const log =
    err.status === 401
      ? `[payments] Razorpay rejected the API credentials (401, ${err.mode} mode): RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET must come from the same ${err.mode} key (regenerating a key changes both).`
      : err.status === 0
        ? `[payments] Razorpay API unreachable (${err.mode} mode): ${err.message}`
        : `[payments] Razorpay API request failed (${err.mode} mode): ${err.message}`;
  return { status: 502, code: "payment_gateway_error", message: GATEWAY_MESSAGE, log };
}

type FetchLike = (url: string, init: RequestInit) => Promise<Response>;

export function createRazorpayApi(config: Pick<RazorpayConfig, "keyId" | "keySecret">, fetchImpl: FetchLike = fetch): RazorpayApi {
  const auth = `Basic ${Buffer.from(`${config.keyId}:${config.keySecret}`).toString("base64")}`;
  const mode = config.keyId.startsWith("rzp_live_") ? "live" : "test";

  async function call<T>(method: "GET" | "POST", path: string, body?: unknown): Promise<T> {
    let res: Response;
    try {
      res = await fetchImpl(`${API}${path}`, {
        method,
        headers: { Authorization: auth, "Content-Type": "application/json", Accept: "application/json" },
        body: body === undefined ? undefined : JSON.stringify(body),
        cache: "no-store",
        signal: AbortSignal.timeout(15_000),
      });
    } catch (e) {
      throw new RazorpayApiError(0, "network_error", (e as Error).name === "TimeoutError" ? "timed out" : "request failed", mode);
    }
    const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (!res.ok) {
      const err = (data.error ?? {}) as { code?: string; description?: string };
      throw new RazorpayApiError(res.status, String(err.code ?? "error"), String(err.description ?? res.statusText).slice(0, 200), mode);
    }
    return data as T;
  }

  return {
    createOrder: (input) => call<RazorpayOrder>("POST", "/orders", input),
    fetchPayment: (paymentId) => call<RazorpayPayment>("GET", `/payments/${encodeURIComponent(paymentId)}`),
    capturePayment: (paymentId, amount, currency) =>
      call<RazorpayPayment>("POST", `/payments/${encodeURIComponent(paymentId)}/capture`, { amount, currency }),
  };
}
