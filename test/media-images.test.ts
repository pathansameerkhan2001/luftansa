import assert from "node:assert/strict";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import sharp from "sharp";
import loader from "@/lib/image-loader";
import { capDensity, IMAGE_QUALITIES, IMAGE_WIDTHS, parseVariantRequest, snapQuality, snapWidth } from "@/lib/media/image-variants";
import { resizeToWebp, serveMediaVariant, WEBP_EFFORT } from "@/lib/media/resize";
import { LocalMediaStorage, type MediaStorage } from "@/lib/media/storage";

const read = (p: string) => readFile(new URL(`../${p}`, import.meta.url), "utf8");

console.log("--- Testing media images (own resizing instead of Vercel Image Optimization) ---");

console.log("1. next/image loader...");
{
  const key = "/media/hero/2026-11/1795417307987-luftansa-luxury-perfume-collection-1-.png";
  assert.equal(loader({ src: key, width: 1080, quality: 80 }), `${key}?w=1080&q=80`, "uploaded media: own resizing route, same key");
  assert.equal(loader({ src: key, width: 1000 }), `${key}?w=1080&q=75`, "width snapped up, default quality");
  assert.equal(loader({ src: "/media/products/a%20b/main/x.png", width: 96, quality: 50 }), "/media/products/a%20b/main/x.png?w=96&q=50", "encoded keys kept");
  const u = new URL(loader({ src: "https://images.unsplash.com/photo-1?w=320&q=75&fm=jpg&fit=crop", width: 256, quality: 75 }));
  assert.equal(u.hostname, "images.unsplash.com");
  assert.deepEqual([u.searchParams.get("w"), u.searchParams.get("fit"), u.searchParams.get("auto")], ["256", "crop", "format"], "Unsplash resizes itself");
  const p = new URL(loader({ src: "https://images.pexels.com/photos/1/pexels-photo-1.jpeg?auto=compress&cs=tinysrgb&dpr=1&w=500", width: 128 }));
  assert.deepEqual([p.searchParams.get("w"), p.searchParams.get("dpr")], ["128", null], "Pexels resizes itself");
  const px = "https://cdn.pixabay.com/photo/2019/07/19/03/44/bergamot-4347906_640.jpg";
  assert.equal(loader({ src: px, width: 96 }), px, "other hosts: unchanged");
  assert.equal(loader({ src: "/images/x.jpg", width: 640 }), "/images/x.jpg?w=640", "public files: unchanged path");
  for (const src of [key, "https://images.unsplash.com/photo-1?w=1", "/images/x.jpg"]) assert.ok(!loader({ src, width: 640 }).includes("/_next/image"), "never Vercel Image Optimization");
  // Every address the loader can produce for /media is accepted by the route.
  for (const w of [1, 15, 16, 17, 500, 3840, 5000]) for (const q of [undefined, 1, 50, 55, 75, 80, 100]) {
    const out = new URL(loader({ src: "/media/logo/logo.jpeg", width: w, quality: q }), "https://x.test");
    assert.equal(parseVariantRequest(out.searchParams).kind, "variant", `w=${w} q=${q} accepted by the route`);
  }
  const config = await read("next.config.ts");
  assert.match(config, /loader: "custom"/);
  assert.match(config, /loaderFile: "\.\/src\/lib\/image-loader\.ts"/);
  console.log("   ✓ /media via own resizing; Unsplash/Pexels via their CDN; others unchanged; never /_next/image");
}

console.log("2. Allowed sizes...");
{
  assert.equal(snapWidth(1), 16);
  assert.equal(snapWidth(3840), 3840);
  assert.equal(snapWidth(9999), 3840);
  assert.equal(snapQuality(77), 75);
  assert.equal(snapQuality(undefined), 75);
  const p = (s: string) => parseVariantRequest(new URLSearchParams(s));
  assert.deepEqual(p(""), { kind: "original" }, "no w: the stored file");
  assert.deepEqual(p("w=640&q=80"), { kind: "variant", width: 640, quality: 80 });
  assert.deepEqual(p("w=640"), { kind: "variant", width: 640, quality: 75 });
  for (const bad of ["w=641", "w=640&q=81", "q=75", "w=abc", "w=-16", "w=1e3"]) assert.equal(p(bad).kind, "invalid", `${bad} rejected`);
  assert.equal(IMAGE_WIDTHS.length * IMAGE_QUALITIES.length, 162, "bounded number of variants per image (Stage 7: + 1440px; + 1536px for 2x tablets)");
  console.log("   ✓ widths and qualities bounded; unknown sizes rejected");
}

console.log("3. Resizing and serving...");
{
  const png = await sharp({ create: { width: 1254, height: 1254, channels: 3, background: { r: 200, g: 160, b: 90 } } }).png().toBuffer();
  const small = await resizeToWebp(png, 256, 75);
  const meta = await sharp(small).metadata();
  assert.deepEqual([meta.format, meta.width, meta.height], ["webp", 256, 256], "resized to the requested width, WebP, aspect kept");
  const big = await sharp(await resizeToWebp(png, 3840, 80)).metadata();
  assert.equal(big.width, 1254, "never enlarged");

  const root = await mkdtemp(path.join(tmpdir(), "luftansa-media-"));
  try {
    const storage = new LocalMediaStorage(root);
    const put = async (key: string, data: Uint8Array) => {
      await mkdir(path.dirname(path.join(root, key)), { recursive: true });
      await writeFile(path.join(root, key), data);
    };
    const key = "products/ambery-nights/main/1795762928650-luftansa_ambery_nights_1254x1254.png";
    await put(key, png);
    await put("reels/videos/clip.mp4", new Uint8Array([0, 0, 0, 24, 102, 116, 121, 112]));
    await put("products/broken/main/broken.png", new TextEncoder().encode("not an image"));
    const get = (k: string, v = { width: 640, quality: 75 }, init?: RequestInit) => serveMediaVariant(new Request(`https://x.test/media/${k}`, init), k, storage, v);

    const r = await get(key);
    assert.equal(r.status, 200);
    assert.equal(r.headers.get("content-type"), "image/webp");
    assert.equal(r.headers.get("cache-control"), "public, max-age=31536000, s-maxage=31536000, immutable", "timestamped upload: cached for a year");
    const body = new Uint8Array(await r.arrayBuffer());
    assert.equal(Number(r.headers.get("content-length")), body.byteLength);
    assert.ok(body.byteLength < png.byteLength, "smaller than the stored file");
    assert.equal((await sharp(body).metadata()).width, 640);
    const etag = r.headers.get("etag")!;
    assert.ok(etag, "ETag");
    assert.equal((await get(key, undefined, { headers: { "if-none-match": etag } })).status, 304, "conditional request");
    const head = await get(key, undefined, { method: "HEAD" });
    assert.equal(head.status, 200);
    assert.equal((await head.arrayBuffer()).byteLength, 0, "HEAD has no body");

    assert.equal((await get("products/missing/main/x.png")).status, 404, "missing file: 404");
    assert.equal((await get("../secret.png")).status, 404, "keys outside the media folders refused");
    assert.equal((await serveMediaVariant(new Request("https://x.test/"), key, null, { width: 640, quality: 75 })).status, 404, "no storage: 404");
    const video = await get("reels/videos/clip.mp4");
    assert.deepEqual([video.status, video.headers.get("content-type")], [200, "video/mp4"], "videos served as stored");
    const broken = await get("products/broken/main/broken.png");
    assert.deepEqual([broken.status, broken.headers.get("content-type")], [200, "image/png"], "unreadable image: stored file, never an error");
    assert.equal((await storage.head(key))!.size, png.byteLength, "stored file unchanged");
  } finally {
    await rm(root, { recursive: true, force: true });
  }
  const route = await read("src/app/media/[...key]/route.ts");
  assert.match(route, /status: 400/, "unsupported sizes: 400");
  console.log("   ✓ WebP at the requested width, no enlargement, cacheable, 304/HEAD, 404s, videos and unreadable files as stored");
}

console.log("4. Card images capped at ~2x density...");
{
  assert.equal(
    capDensity("(min-width: 1280px) 22vw, 82vw"),
    "(min-width: 1280px) and (min-resolution: 2.75dppx) calc(22vw * 0.667), (min-width: 1280px) and (min-resolution: 2.25dppx) calc(22vw * 0.8), (min-width: 1280px) 22vw, " +
      "(min-resolution: 2.75dppx) calc(82vw * 0.667), (min-resolution: 2.25dppx) calc(82vw * 0.8), 82vw",
    "each entry repeated for 3x and 2.5x screens, ahead of the original (order kept)",
  );
  const nested = capDensity("(min-width: 640px) calc((100vw - 104px) / 2.4), min(320px, calc((100vw - 32px) * 0.84))");
  assert.equal(nested.match(/min-resolution/g)?.length, 4, "two resolution entries per original entry");
  assert.ok(nested.includes(", (min-width: 640px) calc((100vw - 104px) / 2.4), (min-resolution: 2.75dppx)"), "commas inside min()/calc() are not entry separators");
  assert.ok(nested.endsWith("calc(min(320px, calc((100vw - 32px) * 0.84)) * 0.8), min(320px, calc((100vw - 32px) * 0.84))"), "default length wrapped whole");
  assert.ok(capDensity("(max-width: 400px) or (orientation: portrait) 50vw").startsWith("((max-width: 400px) or (orientation: portrait)) and (min-resolution: 2.75dppx)"), "an 'or' condition is grouped before 'and'");
  const card = read("src/components/product/ProductPhoto.tsx");
  assert.match(await card, /preset === "card" \? capDensity\(zoomedSizes\) : zoomedSizes/, "cards capped; product-page photos keep the full density");
  console.log("   ✓ resolution conditions added per entry; nested lengths and 'or' conditions handled; cards only");
}

console.log("5. Repeat requests for timestamped uploads skip storage...");
{
  assert.ok(WEBP_EFFORT <= 3, "fast WebP encoding (the visitor waits for the first resize)");
  const png = await sharp({ create: { width: 900, height: 900, channels: 3, background: { r: 30, g: 90, b: 160 } } }).png().toBuffer();
  const root = await mkdtemp(path.join(tmpdir(), "luftansa-media-fast-"));
  try {
    const local = new LocalMediaStorage(root);
    let reads = 0;
    const counted: MediaStorage = { kind: "local", head: (k) => local.head(k), read: (k, r) => (reads++, local.read(k, r)), write: (k, d, t) => local.write(k, d, t), remove: (k) => local.remove(k) };
    const key = "products/fast/main/1796000000000-fast-path.png";
    const fixed = "logo/fast-logo.png";
    for (const k of [key, fixed]) {
      await mkdir(path.dirname(path.join(root, k)), { recursive: true });
      await writeFile(path.join(root, k), png);
    }
    const get = (k: string, init?: RequestInit) => serveMediaVariant(new Request(`https://x.test/media/${k}`, init), k, counted, { width: 384, quality: 75 });

    const first = await get(key);
    const firstBody = new Uint8Array(await first.arrayBuffer());
    const etag = first.headers.get("etag")!;
    assert.equal(reads, 1, "first request reads the stored file once");
    const again = await get(key);
    assert.deepEqual(new Uint8Array(await again.arrayBuffer()), firstBody, "same bytes from memory");
    assert.equal(again.headers.get("etag"), etag, "same ETag");
    assert.equal(again.headers.get("cache-control"), first.headers.get("cache-control"), "same caching headers");
    assert.equal(again.headers.get("last-modified"), first.headers.get("last-modified"), "same Last-Modified");
    assert.equal((await get(key, { headers: { "if-none-match": etag } })).status, 304, "conditional request");
    assert.equal((await get(key, { method: "HEAD" })).status, 200);
    assert.equal(reads, 1, "repeat, conditional and HEAD requests: no storage read at all");

    await get(fixed);
    await get(fixed);
    assert.equal(reads, 3, "fixed keys (contents may change in place) are always read from storage");
  } finally {
    await rm(root, { recursive: true, force: true });
  }
  console.log("   ✓ memory copy and 304 answered without storage for timestamped uploads only; faster encoder");
}

console.log("--- Media image tests passed ---");
