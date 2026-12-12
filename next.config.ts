import type { NextConfig } from "next";
import { IMAGE_DEVICE_SIZES } from "./src/lib/media/image-variants";
import type { RemotePattern } from "next/dist/shared/lib/image-config";

// Optional CloudFront (or other CDN) origin for S3 assets. Server-side only.
const cdnPatterns: RemotePattern[] = [
  // Interim hero photography (Unsplash License) until Luftansa photos are in S3.
  { protocol: "https", hostname: "images.unsplash.com" },
  // Fragrance-note ingredient photography (Pexels / Pixabay licences), src/data/fragrance-profiles.ts.
  { protocol: "https", hostname: "images.pexels.com", pathname: "/photos/**" },
  { protocol: "https", hostname: "cdn.pixabay.com", pathname: "/photo/**" },
];
if (process.env.ASSET_CDN_URL) {
  const { protocol, hostname } = new URL(process.env.ASSET_CDN_URL);
  cdnPatterns.push({ protocol: protocol.replace(":", "") as "http" | "https", hostname });
}

const nextConfig: NextConfig = {
  async redirects() {
    return [
      {
        // There is no collections index page (only /collections/<slug>); the bare path is sent to the
        // full perfume range so typed URLs and CMS-entered links never 404. Exact match: collection pages are unaffected.
        // Temporary (307), so a dedicated index page can replace it later without stale browser caches.
        source: "/collections",
        destination: "/perfumes",
        permanent: false,
      },
    ];
  },
  async headers() {
    return [
      {
        // Explore by Notes images: content-hashed file names (scripts/optimize-note-images.mjs),
        // so they never change in place and can be cached for a year without revalidating.
        source: "/images/notes/:file",
        headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }],
      },
      {
        // Fragrance Oils Wholesale built-in image: content-hashed too (scripts/optimize-wholesale-image.mjs).
        source: "/images/wholesale/:file",
        headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }],
      },
    ];
  },
  images: {
    // Every image goes through src/lib/image-loader.ts (our own /media resizing
    // and the photo CDNs' resizing) instead of Vercel's metered optimizer.
    loader: "custom",
    loaderFile: "./src/lib/image-loader.ts",
    formats: ["image/avif", "image/webp"],
    // Must match what /media resizes (src/lib/media/image-variants.ts).
    deviceSizes: [...IMAGE_DEVICE_SIZES],
    remotePatterns: cdnPatterns,
    // Cache optimized variants for a day; source objects rarely change.
    minimumCacheTTL: 86400,
  },
};

export default nextConfig;
