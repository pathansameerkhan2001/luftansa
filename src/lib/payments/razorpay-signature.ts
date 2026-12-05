/**
 * Razorpay signature checks (HMAC-SHA256, constant-time comparison).
 *
 * - Checkout: HMAC(key secret, "<our stored razorpay order id>|<payment id>").
 *   The order ID always comes from our own database, never from the browser.
 * - Webhook: HMAC(webhook secret, raw request body exactly as received).
 */
import { createHmac, timingSafeEqual } from "node:crypto";

const HEX64 = /^[a-f0-9]{64}$/i;

function hmacHex(secret: string, payload: string): string {
  return createHmac("sha256", secret).update(payload, "utf8").digest("hex");
}

function safeEqualHex(expectedHex: string, actual: string): boolean {
  if (!HEX64.test(actual)) return false;
  const a = Buffer.from(expectedHex, "hex");
  const b = Buffer.from(actual.toLowerCase(), "hex");
  return a.length === b.length && timingSafeEqual(a, b);
}

export function paymentSignature(razorpayOrderId: string, razorpayPaymentId: string, keySecret: string): string {
  return hmacHex(keySecret, `${razorpayOrderId}|${razorpayPaymentId}`);
}

export function verifyPaymentSignature(input: { razorpayOrderId: string; razorpayPaymentId: string; signature: string; keySecret: string }): boolean {
  if (!input.keySecret || !input.razorpayOrderId || !input.razorpayPaymentId) return false;
  return safeEqualHex(paymentSignature(input.razorpayOrderId, input.razorpayPaymentId, input.keySecret), input.signature);
}

export function webhookSignature(rawBody: string, webhookSecret: string): string {
  return hmacHex(webhookSecret, rawBody);
}

export function verifyWebhookSignature(rawBody: string, signature: string | null | undefined, webhookSecret: string): boolean {
  if (!webhookSecret || !signature) return false;
  return safeEqualHex(webhookSignature(rawBody, webhookSecret), signature);
}
