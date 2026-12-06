import "server-only";

import sharp from "sharp";
import { isAllowedAssetKey } from "@/lib/s3";
import { RESIZABLE_IMAGE } from "./image-variants";
import { mediaCacheControl, serveMedia } from "./serve";
import type { MediaStorage } from "./storage";

const notFound = () => new Response("Not found", { status: 404, headers: { "Cache-Control": "no-store" } });

/** Resizes image bytes to at most `width` pixels wide (never enlarged), as WebP. Exported for tests. */
export async function resizeToWebp(input: Uint8Array, width: number, quality: number): Promise<Uint8Array<ArrayBuffer>> {
  const out = await sharp(input, { failOn: "error" })
    .rotate() // respect the camera orientation before EXIF is dropped
    .resize({ width, withoutEnlargement: true })
    .webp({ quality })
    .toBuffer();
  return new Uint8Array(out.buffer.slice(out.byteOffset, out.byteOffset + out.byteLength) as ArrayBuffer);
}

/**
 * Recently resized copies, kept in memory (bounded to 48 MB, least recently
 * used dropped first), so a variant the CDN has not cached yet is not resized
 * again on every request to this server instance. Keyed by the stored file's
 * ETag too, so a changed file never gets an old copy. Concurrent requests for
 * the same copy share one resize.
 */
export const VARIANT_CACHE_BYTES = 48 * 1024 * 1024;
const variantCache = new Map<string, Uint8Array<ArrayBuffer>>();
let variantCacheBytes = 0;
const inFlight = new Map<string, Promise<Uint8Array<ArrayBuffer>>>();

function rememberVariant(id: string, bytes: Uint8Array<ArrayBuffer>) {
  if (bytes.byteLength > VARIANT_CACHE_BYTES / 8) return;
  const old = variantCache.get(id);
  if (old) variantCacheBytes -= old.byteLength;
  variantCache.delete(id);
  variantCache.set(id, bytes);
  variantCacheBytes += bytes.byteLength;
  for (const [k, v] of variantCache) {
    if (variantCacheBytes <= VARIANT_CACHE_BYTES) break;
    variantCache.delete(k);
    variantCacheBytes -= v.byteLength;
  }
}

/** A cached copy (moved to most recently used), or undefined. */
function cachedVariant(id: string) {
  const hit = variantCache.get(id);
  if (hit) {
    variantCache.delete(id);
    variantCache.set(id, hit);
  }
  return hit;
}

/** Test hook: the in-memory copies currently kept. */
export const variantCacheStats = () => ({ entries: variantCache.size, bytes: variantCacheBytes });

/**
 * GET|HEAD /media/<key>?w=<width>&q=<quality>: a resized WebP copy of a stored
 * image (the stored file itself is never changed). Videos and other files,
 * and any image the resizer cannot read, are served exactly as stored, so a
 * picture is never lost because of resizing.
 */
export async function serveMediaVariant(
  request: Request,
  key: string,
  storage: MediaStorage | null,
  variant: { width: number; quality: number },
): Promise<Response> {
  if (!isAllowedAssetKey(key) || !storage) return notFound();
  const method = request.method.toUpperCase();
  if ((method !== "GET" && method !== "HEAD") || !RESIZABLE_IMAGE.test(key)) return serveMedia(request, key, storage);

  try {
    const obj = await storage.read(key);
    if (!obj) return notFound();
    const etag = obj.etag ? `"${obj.etag.replace(/"/g, "")}-w${variant.width}q${variant.quality}"` : undefined;
    const headers = new Headers({ "Content-Type": "image/webp", "Cache-Control": mediaCacheControl(key), "X-Content-Type-Options": "nosniff" });
    if (etag) headers.set("ETag", etag);
    if (obj.lastModified) headers.set("Last-Modified", obj.lastModified.toUTCString());
    if (etag && request.headers.get("if-none-match") === etag) {
      await obj.body.cancel().catch(() => {});
      return new Response(null, { status: 304, headers });
    }

    // Without an ETag the file's version is unknown: always resized afresh.
    const cacheId = etag ? `${key}\n${etag}` : undefined;
    const hit = cacheId ? cachedVariant(cacheId) : undefined;
    if (hit) {
      await obj.body.cancel().catch(() => {});
      headers.set("Content-Length", String(hit.byteLength));
      return new Response(method === "HEAD" ? null : hit, { status: 200, headers });
    }

    const original = new Uint8Array(await new Response(obj.body).arrayBuffer());
    let resized: Uint8Array<ArrayBuffer>;
    try {
      const pending = cacheId ? inFlight.get(cacheId) : undefined;
      if (pending) resized = await pending;
      else {
        const job = resizeToWebp(original, variant.width, variant.quality);
        if (cacheId) inFlight.set(cacheId, job);
        try {
          resized = await job;
        } finally {
          if (cacheId) inFlight.delete(cacheId);
        }
        if (cacheId) rememberVariant(cacheId, resized);
      }
    } catch (error) {
      console.error("[media] Could not resize; serving the stored file:", key, (error as Error).message);
      const h = new Headers({ "Content-Type": obj.contentType, "Cache-Control": mediaCacheControl(key), "X-Content-Type-Options": "nosniff" });
      h.set("Content-Length", String(original.byteLength));
      return new Response(method === "HEAD" ? null : original, { status: 200, headers: h });
    }
    headers.set("Content-Length", String(resized.byteLength));
    return new Response(method === "HEAD" ? null : resized, { status: 200, headers });
  } catch (error) {
    console.error("[media] Failed to load asset:", key, (error as Error).name);
    return new Response("Asset unavailable", { status: 502, headers: { "Cache-Control": "no-store" } });
  }
}
