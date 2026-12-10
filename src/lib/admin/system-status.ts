import "server-only";

import { awsCredentialMode } from "@/lib/aws/credentials";
import { getDbConfig } from "@/lib/db/config";
import { readRazorpayConfig, type RazorpayMode } from "@/lib/payments/razorpay-config";
import { deploymentEnv, previewDatabaseProblems, previewStorageProblems, type DeploymentEnv } from "@/lib/runtime/preview-isolation";

export type ServiceConnectivityState = "operational" | "connected" | "configuration_pending" | "unavailable";

export interface RazorpaySystemSummary {
  configured: boolean;
  mode?: RazorpayMode;
  keyIdHint?: string;
  webhookSecretSet: boolean;
  problem?: string;
  notes: string[];
}

/**
 * Configuration status for the admin dashboard. Reads environment presence
 * only (never returns secret values or runs AWS calls here).
 */
export interface SystemStatus {
  /** production / preview (Vercel Preview, isolated) / local. */
  deployment: DeploymentEnv;
  /** Preview only: why the database or media storage is disabled (variable names only). */
  isolationProblems: string[];
  database: { configured: boolean; table?: string; region?: string };
  storage: { configured: boolean; bucket?: string; cdn: boolean };
  credentials: { mode: "vercel-oidc" | "default-chain"; usesLongLivedKeys: boolean };
  payments: RazorpaySystemSummary;
}

export function getSystemStatus(): SystemStatus {
  const deployment = deploymentEnv();
  const isolationProblems = deployment === "preview" ? [...new Set([...previewDatabaseProblems(), ...previewStorageProblems()])] : [];
  const db = getDbConfig();
  const bucket = process.env.AWS_S3_BUCKET?.trim();
  const mode = awsCredentialMode();
  const storageIsolated = deployment !== "preview" || previewStorageProblems().length === 0;
  const rzp = readRazorpayConfig();

  return {
    deployment,
    isolationProblems,
    database: db ? { configured: true, table: db.tableName, region: db.region } : { configured: false },
    storage: {
      configured: Boolean(bucket && process.env.AWS_REGION?.trim()) && storageIsolated,
      bucket: bucket || undefined,
      cdn: deployment === "production" && Boolean(process.env.ASSET_CDN_URL?.trim()),
    },
    credentials: {
      mode,
      // A Preview never uses long-lived keys, even when they are present.
      usesLongLivedKeys: deployment !== "preview" && mode === "default-chain" && Boolean(process.env.AWS_ACCESS_KEY_ID?.trim()),
    },
    payments: rzp.ok
      ? {
          configured: true,
          mode: rzp.config.mode,
          keyIdHint: rzp.diagnostics.keyIdHint,
          webhookSecretSet: rzp.diagnostics.webhookSecret === "set",
          notes: rzp.diagnostics.notes,
        }
      : {
          configured: false,
          mode: rzp.diagnostics.mode,
          keyIdHint: rzp.diagnostics.keyIdHint,
          webhookSecretSet: rzp.diagnostics.webhookSecret === "set",
          problem: rzp.problem,
          notes: rzp.diagnostics.notes,
        },
  };
}
