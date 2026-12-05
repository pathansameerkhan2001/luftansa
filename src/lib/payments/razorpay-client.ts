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
    public readonly status: number,
    public readonly code: string,
    description: string,
  ) {
    super(`Razorpay API error ${status} ${code}: ${description}`);
  }
}

type FetchLike = (url: string, init: RequestInit) => Promise<Response>;

export function createRazorpayApi(config: Pick<RazorpayConfig, "keyId" | "keySecret">, fetchImpl: FetchLike = fetch): RazorpayApi {
  const auth = `Basic ${Buffer.from(`${config.keyId}:${config.keySecret}`).toString("base64")}`;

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
      throw new RazorpayApiError(0, "network_error", (e as Error).name === "TimeoutError" ? "timed out" : "request failed");
    }
    const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (!res.ok) {
      const err = (data.error ?? {}) as { code?: string; description?: string };
      throw new RazorpayApiError(res.status, String(err.code ?? "error"), String(err.description ?? res.statusText).slice(0, 200));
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
