/**
 * Basic fixed-window rate limit per client IP, stored on the existing table.
 * The IP is never stored: only a SHA-256 hash of it. Items carry `expiresAt`
 * (epoch seconds), so DynamoDB TTL can remove them if it is enabled on that
 * attribute; without TTL they are tiny and harmless.
 */
import { ENTITY, keys } from "../db/keys";
import { ConflictError, type Repository } from "../db/repository";
import { rateLimitItemSchema } from "./schemas";
import { sha256Hex } from "./orders-service";

export interface RateLimitRule {
  scope: "checkout" | "whatsapp";
  limit: number;
  windowSeconds: number;
}

export const RATE_LIMITS = {
  checkout: { scope: "checkout", limit: 20, windowSeconds: 600 },
  whatsapp: { scope: "whatsapp", limit: 5, windowSeconds: 600 },
} as const satisfies Record<string, RateLimitRule>;

/** Client IP from the proxy headers set by the hosting platform (Vercel). */
export function clientIp(headers: Headers): string {
  const forwarded = headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return forwarded || headers.get("x-real-ip")?.trim() || "unknown";
}

/** Counts one request; returns false when the client is over the limit. */
export async function takeRateLimit(repo: Repository, rule: RateLimitRule, ip: string, now: Date = new Date()): Promise<boolean> {
  const nowSec = Math.floor(now.getTime() / 1000);
  const windowStart = nowSec - (nowSec % rule.windowSeconds);
  const key = keys.rateLimit(rule.scope, sha256Hex(`rate-limit:${ip}`), windowStart);
  const iso = now.toISOString();

  for (let attempt = 0; attempt < 4; attempt++) {
    const current = await repo.get(key, rateLimitItemSchema);
    if (current && current.count >= rule.limit) return false;
    try {
      if (!current) {
        await repo.create(
          { ...key, entityType: ENTITY.rateLimit, createdAt: iso, updatedAt: iso, version: 1, count: 1, expiresAt: windowStart + rule.windowSeconds * 2 },
          rateLimitItemSchema,
        );
      } else {
        await repo.replace({ ...current, count: current.count + 1 }, rateLimitItemSchema, current.version);
      }
      return true;
    } catch (e) {
      if (!(e instanceof ConflictError)) throw e;
    }
  }
  // Heavy contention from one client: treat as over the limit.
  return false;
}
