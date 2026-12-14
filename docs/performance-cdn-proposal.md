# Proposal: hosting and image-delivery changes (needs approval)

Status: **proposal only. Nothing here has been applied.** Each step changes production hosting, storage or the upload workflow, so each needs explicit approval before it is made.

Measured 14 Dec 2026 against `https://luftansa.vercel.app`, from a client in India.

## What the measurements show

| Finding | Evidence |
|---|---|
| Functions run in **Washington DC (`iad1`)**, while the S3 bucket and DynamoDB are in **Hyderabad (`ap-south-2`)** and the visitors are in India. | Every response carries `X-Vercel-Id: bom1::iad1::…` (edge in Mumbai, function in `iad1`). No region is set in `vercel.json`. |
| An image the CDN has not cached yet (`MISS`) takes **0.65–2.65 s** before its first byte. A cached one (`HIT`) takes about 0.2 s. | 40 variant requests: every first request was a `MISS` (0.65–2.65 s), and every repeat was a `HIT` (0.13–0.35 s). |
| Most variants were cold, including the hero at the widths phones use (640 and 828 px). | Vercel gives each deployment a fresh CDN cache key for dynamic routes, and its retention is best-effort per region. So every deploy, and every size that is requested rarely, starts cold. |
| On a miss, the function downloads the **2–3 MB PNG original** from Hyderabad, then resizes it. | The originals are PNG uploads of 2–3.3 MB. The variants are small: 39–213 KB of WebP. |
| An HTML page that needs revalidating took **3.3 s** to its first byte. | Homepage `X-Vercel-Cache: REVALIDATED`, TTFB 3.34 s (server-rendered in `iad1`, reading DynamoDB in Hyderabad). |

The images themselves are already small and well sized. **The slowness is in the delivery path, not in the image bytes.**

## Already done in code (no approval needed, in this working tree)

- Faster WebP encoding (`effort: 2`). A cold resize is 20–36% faster (1440 px: 379 → 244 ms locally), for files 2–3% larger and ≤0.34 dB PSNR lower.
- Requests for timestamped uploads that this instance has already seen no longer download the original from S3 again: both `304` responses and memory-cache hits are answered without a storage call.

These changes shorten a miss. They cannot remove the cross-region round trips, and they cannot keep the CDN warm across deploys. The steps below do that.

## Proposed steps, in order of value and risk

### 1. Run functions in Mumbai (`bom1`): one line, easy to reverse

```jsonc
// vercel.json
{
  "regions": ["bom1"],
  "git": { "deploymentEnabled": { /* unchanged */ } }
}
```

- Mumbai is the Vercel region closest to `ap-south-2`. Each S3 and DynamoDB call drops from an intercontinental round trip (~200+ ms) to a regional one (~10–20 ms).
- This speeds up every image miss and every page that is rendered or revalidated, including checkout, the order APIs and the admin pages.
- Check first: that the Vercel plan allows choosing the function region, and that Razorpay webhooks and Cognito callbacks are not tied to a region (they are plain HTTPS, so they should not be).
- Rollback: remove the line and redeploy.

### 2. Make image variants survive deploys

Pick one of these options:

- **2a. Generate the variants at upload time (recommended).** When the Admin uploads an image, also write the widths the site uses (384, 640, 750, 828, 1080, 1440, 1920) as WebP, and optionally as AVIF. AVIF takes 2–5 s per image to encode, so it is only practical at upload time, never while a visitor waits. Store them under a separate prefix, for example `variants/<key>/w640-q75.webp`. `/media/<key>?w=…` would then serve the stored variant: a single small S3 read, with no 3 MB download and no resize. If a variant is missing, the route falls back to resizing, as it does today.
  - This changes the upload workflow and writes new objects to the production bucket, so it needs approval.
  - One-off backfill: a script, run once with approval, that generates the variants for existing uploads.
- **2b. Write back on the first miss.** The media route stores each variant it generates in `variants/…`. Fewer workflow changes, but the first visitor to ask for each size still waits once.

### 3. Put CloudFront in front of the bucket (optional, after step 2)

Use a CloudFront distribution with Origin Access Control on the private bucket, serving the stored variants with `Cache-Control: public, max-age=31536000, immutable` (the keys are timestamped, so their content never changes). Then set `ASSET_CDN_URL`. CloudFront has edge locations in Hyderabad and Mumbai, and its cache does not reset when Vercel deploys.

> **Do not set `ASSET_CDN_URL` before the image loader supports it.** Today `src/lib/image-loader.ts` passes any URL it does not recognise through unchanged. With `ASSET_CDN_URL` set, every visitor would download the **2–3 MB original PNGs**. The loader must first map CDN URLs to the stored variants from step 2, for example `${cdn}/variants/<key>/w${w}-q${q}.webp`.

### 4. Until then: warm the cache after each deploy (operational)

A small script, run against production after each deploy with approval, can request each homepage and listing image at the widths phones and laptops actually ask for: 640, 750, 828, 1080 and 1200 px for phones; 384, 1440 and 1920 px for laptops. The first real visitor then gets a `HIT`. The script only reads; it changes nothing.

## Not recommended

- Switching back to Vercel Image Optimization (`/_next/image`). It is metered, and running out of quota broke images in production before (see `src/lib/image-loader.ts`).
- Lowering image quality. The bytes are already small; the delay is in delivery.
