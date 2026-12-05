/**
 * Razorpay configuration (server environment only).
 *
 *   RAZORPAY_KEY_ID               rzp_test_… (public key ID, also sent to the browser)
 *   RAZORPAY_KEY_SECRET           server-only, never sent to the browser or logged
 *   RAZORPAY_WEBHOOK_SECRET       server-only, the secret set on the Dashboard webhook
 *   NEXT_PUBLIC_RAZORPAY_KEY_ID   optional; when set it must equal RAZORPAY_KEY_ID
 *
 * Test Mode only: a live key (rzp_live_…) is refused unless
 * RAZORPAY_ALLOW_LIVE_MODE=true is set deliberately, after approval.
 */

type Env = Record<string, string | undefined>;

export interface RazorpayConfig {
  keyId: string;
  keySecret: string;
  webhookSecret?: string;
  mode: "test" | "live";
}

export type RazorpayConfigResult = { ok: true; config: RazorpayConfig } | { ok: false; problem: string };

const KEY_ID = /^rzp_(test|live)_[A-Za-z0-9]{8,32}$/;

export function readRazorpayConfig(env: Env = process.env): RazorpayConfigResult {
  const keyId = env.RAZORPAY_KEY_ID?.trim();
  const keySecret = env.RAZORPAY_KEY_SECRET?.trim();
  if (!keyId || !keySecret) return { ok: false, problem: "RAZORPAY_KEY_ID / RAZORPAY_KEY_SECRET are not set" };
  const match = KEY_ID.exec(keyId);
  if (!match) return { ok: false, problem: "RAZORPAY_KEY_ID is not a valid Razorpay key ID" };
  const mode = match[1] as "test" | "live";
  if (mode === "live" && env.RAZORPAY_ALLOW_LIVE_MODE !== "true") {
    return { ok: false, problem: "Live Razorpay keys are disabled (Test Mode only)" };
  }
  const publicKeyId = env.NEXT_PUBLIC_RAZORPAY_KEY_ID?.trim();
  if (publicKeyId && publicKeyId !== keyId) {
    return { ok: false, problem: "NEXT_PUBLIC_RAZORPAY_KEY_ID does not match RAZORPAY_KEY_ID" };
  }
  const webhookSecret = env.RAZORPAY_WEBHOOK_SECRET?.trim() || undefined;
  return { ok: true, config: { keyId, keySecret, webhookSecret, mode } };
}

/** Logs a configuration problem once (never a secret value). */
let warned = false;
export function warnRazorpayConfig(problem: string): void {
  if (warned) return;
  warned = true;
  console.warn(`[payments] Online payment disabled: ${problem}.`);
}
