/**
 * Razorpay configuration (server environment only).
 *
 *   RAZORPAY_KEY_ID               rzp_test_… or rzp_live_… (public key ID, also sent to the browser)
 *   RAZORPAY_KEY_SECRET           server-only, never sent to the browser or logged
 *   RAZORPAY_WEBHOOK_SECRET       server-only, the secret set on the Dashboard webhook
 *                                 (Test and Live webhooks each have their own secret)
 *   NEXT_PUBLIC_RAZORPAY_KEY_ID   optional; when set it must equal RAZORPAY_KEY_ID
 *
 * The mode follows the key: rzp_test_ keys run Test Mode anywhere; rzp_live_
 * keys run Live Mode, but only in the real Production deployment (Vercel
 * Production). A Preview deployment or a local machine never takes real
 * payments, even if Live keys are present there.
 *
 * Diagnostics (describeRazorpayConfig) name every problem without ever
 * including a secret: only "set"/"missing" and the last 4 characters of the
 * public key ID.
 */
import { deploymentEnv, type DeploymentEnv } from "@/lib/runtime/preview-isolation";

type Env = Record<string, string | undefined>;

export type RazorpayMode = "test" | "live";

export interface RazorpayConfig {
  keyId: string;
  keySecret: string;
  webhookSecret?: string;
  mode: RazorpayMode;
}

export interface RazorpayDiagnostics {
  deployment: DeploymentEnv;
  /** Mode implied by RAZORPAY_KEY_ID, when it is a valid key ID. */
  mode?: RazorpayMode;
  /** "…AB12": last 4 characters of the public key ID (never the secret). */
  keyIdHint?: string;
  keySecret: "set" | "missing";
  webhookSecret: "set" | "missing";
  publicKeyId: "matches" | "not set" | "mismatch";
  /** Non-blocking observations (e.g. no webhook secret). */
  notes: string[];
}

export type RazorpayConfigResult =
  | { ok: true; config: RazorpayConfig; diagnostics: RazorpayDiagnostics }
  | { ok: false; problems: string[]; problem: string; diagnostics: RazorpayDiagnostics };

const KEY_ID = /^rzp_(test|live)_[A-Za-z0-9]{8,32}$/;

const modeOf = (keyId: string | undefined): RazorpayMode | undefined => {
  const m = keyId ? KEY_ID.exec(keyId) : null;
  return m ? (m[1] as RazorpayMode) : undefined;
};

export function readRazorpayConfig(env: Env = process.env): RazorpayConfigResult {
  const deployment = deploymentEnv(env);
  const keyId = env.RAZORPAY_KEY_ID?.trim() || undefined;
  const keySecret = env.RAZORPAY_KEY_SECRET?.trim() || undefined;
  const webhookSecret = env.RAZORPAY_WEBHOOK_SECRET?.trim() || undefined;
  const publicKeyId = env.NEXT_PUBLIC_RAZORPAY_KEY_ID?.trim() || undefined;
  const mode = modeOf(keyId);

  const problems: string[] = [];
  const notes: string[] = [];

  if (!keyId) problems.push("RAZORPAY_KEY_ID is not set");
  else if (!mode) problems.push("RAZORPAY_KEY_ID is not a valid Razorpay key ID (expected rzp_test_… or rzp_live_…)");

  if (!keySecret) problems.push("RAZORPAY_KEY_SECRET is not set");
  else if (/\s/.test(keySecret)) problems.push("RAZORPAY_KEY_SECRET contains spaces or line breaks (copy-paste error?)");
  else if (keySecret === keyId || /^rzp_(test|live)_/.test(keySecret)) problems.push("RAZORPAY_KEY_SECRET holds a key ID, not the key secret");

  if (mode === "live" && deployment !== "production") {
    problems.push(`Live Razorpay keys are only allowed in the Production deployment (this is ${deployment}); use rzp_test_ keys here`);
  }

  let publicStatus: RazorpayDiagnostics["publicKeyId"] = "not set";
  if (publicKeyId) {
    publicStatus = publicKeyId === keyId ? "matches" : "mismatch";
    if (publicStatus === "mismatch") {
      const publicMode = modeOf(publicKeyId);
      problems.push(
        publicMode && mode && publicMode !== mode
          ? `NEXT_PUBLIC_RAZORPAY_KEY_ID is a ${publicMode} key but RAZORPAY_KEY_ID is a ${mode} key (Test and Live keys mixed)`
          : "NEXT_PUBLIC_RAZORPAY_KEY_ID does not match RAZORPAY_KEY_ID",
      );
    }
  }

  if (!webhookSecret) notes.push("RAZORPAY_WEBHOOK_SECRET is not set: webhooks are rejected and payments are confirmed only by the checkout's verification call");
  if (env.RAZORPAY_ALLOW_LIVE_MODE !== undefined) notes.push("RAZORPAY_ALLOW_LIVE_MODE is no longer used and is ignored");

  const diagnostics: RazorpayDiagnostics = {
    deployment,
    ...(mode ? { mode, keyIdHint: `…${keyId!.slice(-4)}` } : {}),
    keySecret: keySecret ? "set" : "missing",
    webhookSecret: webhookSecret ? "set" : "missing",
    publicKeyId: publicStatus,
    notes,
  };

  if (problems.length > 0 || !keyId || !keySecret || !mode) {
    return { ok: false, problems, problem: problems.join("; "), diagnostics };
  }
  return { ok: true, config: { keyId, keySecret, webhookSecret, mode }, diagnostics };
}

/** One-line, secret-free summary for server logs. */
export function describeRazorpayConfig(result: RazorpayConfigResult): string {
  const d = result.diagnostics;
  const facts = [
    `deployment: ${d.deployment}`,
    `key ID: ${d.keyIdHint ? `${d.mode} ${d.keyIdHint}` : "not set or invalid"}`,
    `key secret: ${d.keySecret}`,
    `webhook secret: ${d.webhookSecret}`,
    `public key ID: ${d.publicKeyId}`,
  ].join(", ");
  const notes = d.notes.length ? ` Notes: ${d.notes.join("; ")}.` : "";
  return result.ok
    ? `[payments] Razorpay ${result.config.mode.toUpperCase()} mode enabled (${facts}).${notes}`
    : `[payments] Online payment disabled: ${result.problem}. (${facts})${notes}`;
}

/** Logs the configuration summary once per server instance (never a secret value). */
let logged = false;
export function logRazorpayConfigOnce(result: RazorpayConfigResult): void {
  if (logged) return;
  logged = true;
  const line = describeRazorpayConfig(result);
  if (result.ok) console.info(line);
  else console.warn(line);
}
