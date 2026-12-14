import "server-only";

import sharp from "sharp";
import { isAllowedAssetKey } from "@/lib/s3";
import { RESIZABLE_IMAGE } from "./image-variants";
import { isVersionedKey, mediaCacheControl, serveMedia } from "./serve";
import type { MediaStorage } from "./storage";

const notFound = () => new Response("Not found", { status: 404, headers: { "Cache-Control": "no-store" } });

/**
 * WebP encoder effort (0 fastest – 6 smallest; sharp's default is 4). Every
 * resize happens while a visitor waits for the image (the first request for
 * a size after a deploy, before the CDN has it), so speed matters more than
 * the last few bytes: on the site's 2–3 MB PNG uploads effort 2 encodes 2–4×
 * faster than 4 (e.g. 1440px: ~1000 ms → ~420 ms) for ~3% larger files at the
 * same quality setting.
 */
export const WEBP_EFFORT = 2;

/** Resizes image bytes to at most `width` pixels wide (never enlarged), as WebP. Exported for tests. */
export async function resizeToWebp(input: Uint8Array, width: number, quality: number): Promise<Uint8Array<ArrayBuffer>> {
  const out = await sharp(input, { failOn: "error" })
    .rotate() // respect the camera orientation before EXIF is dropped
    .resize({ width, withoutEnlargement: true })
    .webp({ quality, effort: WEBP_EFFORT })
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
 * Stored-file versions of timestamped uploads already read by this server
 * instance. Their bytes never change (serve.ts: isVersionedKey), so a repeat
 * request (a conditional 304, or a copy still in the memory cache above) is
 * answered without first downloading the 2–3 MB original from storage again,
 * which costs a cross-region round trip in production. Bounded; oldest dropped.
 */
const KNOWN_VERSIONS_MAX = 2000;
const knownVersions = new Map<string, { etag: string; lastModified?: Date }>();

function rememberVersion(key: string, etag: string, lastModified?: Date) {
  if (!isVersionedKey(key)) return;
  knownVersions.delete(key);
  knownVersions.set(key, { etag, lastModified });
  if (knownVersions.size > KNOWN_VERSIONS_MAX) knownVersions.delete(knownVersions.keys().next().value!);
}

const variantEtag = (storedEtag: string, v: { width: number; quality: number }) => `"${storedEtag.replace(/"/g, "")}-w${v.width}q${v.quality}"`;

function variantHeaders(key: string, etag: string | undefined, lastModified: Date | undefined) {
  const headers = new Headers({ "Content-Type": "image/webp", "Cache-Control": mediaCacheControl(key), "X-Content-Type-Options": "nosniff" });
  if (etag) headers.set("ETag", etag);
  if (lastModified) headers.set("Last-Modified", lastModified.toUTCString());
  return headers;
}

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

  // Fast path (timestamped uploads already seen here): no storage request at all.
  const known = knownVersions.get(key);
  if (known) {
    const etag = variantEtag(known.etag, variant);
    const headers = variantHeaders(key, etag, known.lastModified);
    if (request.headers.get("if-none-match") === etag) return new Response(null, { status: 304, headers });
    const hit = cachedVariant(`${key}\n${etag}`);
    if (hit) {
      headers.set("Content-Length", String(hit.byteLength));
      return new Response(method === "HEAD" ? null : hit, { status: 200, headers });
    }
  }

  try {
    const obj = await storage.read(key);
    if (!obj) return notFound();
    const etag = obj.etag ? variantEtag(obj.etag, variant) : undefined;
    const headers = variantHeaders(key, etag, obj.lastModified);
    if (obj.etag) rememberVersion(key, obj.etag, obj.lastModified);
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
