import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import sharp from "sharp";
import { GOOGLE_REVIEWS_PAGE_URL, PLACES_FIELD_MASK, fetchGoogleReviews, googleReviewsConfig, parsePlaceDetails } from "@/lib/reviews/google-reviews";
import { SUPPLIED_REVIEWS, contributorId, suppliedReviewsNotIn } from "@/data/customer-reviews";
import { IMAGE_DEVICE_SIZES, IMAGE_WIDTHS, snapWidth } from "@/lib/media/image-variants";
import { MEDIA_CACHE_CONTROL, MEDIA_IMMUTABLE_CACHE_CONTROL, mediaCacheControl } from "@/lib/media/serve";
import { serveMediaVariant, variantCacheStats } from "@/lib/media/resize";
import { LocalMediaStorage } from "@/lib/media/storage";

const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");

console.log("--- Stage 7: Google reviews, image delivery ---");

console.log("1. Google reviews: configuration stays on the server...");
{
  assert.equal(googleReviewsConfig({}), null, "not configured: off");
  assert.equal(googleReviewsConfig({ GOOGLE_PLACES_API_KEY: "k" }), null, "a key alone is not enough");
  assert.equal(googleReviewsConfig({ GOOGLE_PLACES_API_KEY: "k", GOOGLE_PLACE_ID: "bad id!" }), null, "malformed Place ID refused");
  const ok = googleReviewsConfig({ GOOGLE_PLACES_API_KEY: " k ", GOOGLE_PLACE_ID: "ChIJtestPlaceId0123" })!;
  assert.deepEqual(ok, { apiKey: "k", placeId: "ChIJtestPlaceId0123", apiBase: "https://places.googleapis.com/v1" });
  const env = { GOOGLE_PLACES_API_KEY: "k", GOOGLE_PLACE_ID: "ChIJtestPlaceId0123", GOOGLE_PLACES_API_BASE: "http://127.0.0.1:4555" };
  assert.equal(googleReviewsConfig(env)!.apiBase, "http://127.0.0.1:4555", "local mock allowed outside production");
  assert.equal(googleReviewsConfig({ ...env, VERCEL_ENV: "production" })!.apiBase, "https://places.googleapis.com/v1", "never in production");
  assert.equal(googleReviewsConfig({ ...env, GOOGLE_PLACES_API_BASE: "https://evil.example" })!.apiBase, "https://places.googleapis.com/v1", "only localhost overrides");
  assert.equal(PLACES_FIELD_MASK, "rating,userRatingCount,reviews,googleMapsUri", "only the fields shown");
  const lib = read("src/lib/reviews/google-reviews.ts");
  assert.match(lib, /^import "server-only";/m, "server-only module");
  assert.match(lib, /"X-Goog-Api-Key": config\.apiKey/, "key sent in a header from the server");
  for (const f of ["src/lib/reviews/google-reviews.ts", "src/components/reviews/GoogleReviews.tsx", ".env.example"]) {
    assert.doesNotMatch(read(f), /NEXT_PUBLIC_GOOGLE/, `${f}: no browser-exposed Google variable`);
  }
  assert.doesNotMatch(read("src/components/reviews/GoogleReviews.tsx"), /^"use client"/m, "Server Component: no review code or key in the browser");
  assert.match(read(".env.example"), /^GOOGLE_PLACES_API_KEY=$/m);
  assert.match(read(".env.example"), /^GOOGLE_PLACE_ID=$/m);
  console.log("   ✓ off unless key + Place ID; server-only; mock base never in production");
}

console.log("2. Google reviews: only verified data, nothing filled in...");
{
  // Fixture in the Places API (New) response shape; obviously fictional test values.
  const place = {
    rating: 4.66,
    userRatingCount: 12,
    googleMapsUri: "https://maps.google.com/?cid=1",
    reviews: [
      { rating: 5, relativePublishTimeDescription: "a month ago", publishTime: "2026-10-01T10:00:00Z", text: { text: "Test review one." }, authorAttribution: { displayName: "Test Reviewer A", uri: "https://www.google.com/maps/contrib/1" } },
      { rating: 4, text: { text: "Missing author" }, authorAttribution: {} },
      { rating: 4, text: { text: "   " }, authorAttribution: { displayName: "Empty Text" } },
      { text: { text: "No rating" }, authorAttribution: { displayName: "Test Reviewer C" } },
      { rating: 3, originalText: { text: "Original only." }, authorAttribution: { displayName: "Test Reviewer B", uri: "http://insecure.example" } },
    ],
  };
  const data = parsePlaceDetails(place);
  assert.ok(data);
  assert.equal(data.rating, 4.7, "one decimal");
  assert.equal(data.reviewCount, 12);
  assert.equal(data.url, "https://maps.google.com/?cid=1");
  assert.deepEqual(data.reviews.map((r) => r.author), ["Test Reviewer A", "Test Reviewer B"], "incomplete reviews left out (no guessing)");
  assert.deepEqual(data.reviews[0], { author: "Test Reviewer A", authorUrl: "https://www.google.com/maps/contrib/1", rating: 5, text: "Test review one.", relativeTime: "a month ago", publishTime: "2026-10-01T10:00:00.000Z" });
  assert.equal(data.reviews[1].text, "Original only.", "original text when no translation");
  assert.equal(data.reviews[1].authorUrl, undefined, "non-https profile link dropped, review kept");
  assert.equal(parsePlaceDetails({ ...place, reviews: ["junk", null, 7, place.reviews[0]] })!.reviews.length, 1, "malformed reviews skipped individually");
  assert.equal(parsePlaceDetails({ userRatingCount: 3, reviews: place.reviews }), null, "no rating: no data");
  assert.equal(parsePlaceDetails({ rating: 5 }), null, "no count: no data");
  assert.equal(parsePlaceDetails({ rating: 5, userRatingCount: 0 }), null, "zero reviews: no data");
  assert.equal(parsePlaceDetails({ rating: 9, userRatingCount: 3 }), null, "impossible rating refused");
  assert.equal(parsePlaceDetails("<html>"), null);
  const many = parsePlaceDetails({ ...place, reviews: Array.from({ length: 9 }, () => place.reviews[0]) })!;
  assert.equal(many.reviews.length, 6, "at most six");
  assert.equal(parsePlaceDetails({ rating: 4.2, userRatingCount: 3 })!.url, GOOGLE_REVIEWS_PAGE_URL, "no Maps link: the supplied page");
  assert.match(GOOGLE_REVIEWS_PAGE_URL, /^https:\/\/www\.google\.com\/search\?q=lufthansa\+frangues\+kadapa#lrd=0x3bb371f38810abef:0x999a9521b04316ad,1,,,,$/, "the supplied business page");

  // Network: never throws, never shows partial or stale guesses.
  const realFetch = globalThis.fetch;
  const env = { GOOGLE_PLACES_API_KEY: "k", GOOGLE_PLACE_ID: "ChIJtestPlaceId0123" };
  try {
    let seen: { url: string; headers: Record<string, string> } | undefined;
    globalThis.fetch = (async (url: string, init: RequestInit) => {
      seen = { url, headers: init.headers as Record<string, string> };
      return new Response(JSON.stringify(place), { status: 200 });
    }) as typeof fetch;
    assert.equal((await fetchGoogleReviews(env))!.reviewCount, 12);
    assert.equal(seen!.url, "https://places.googleapis.com/v1/places/ChIJtestPlaceId0123?languageCode=en");
    assert.equal(seen!.headers["X-Goog-Api-Key"], "k");
    assert.doesNotMatch(seen!.url, /key=/, "key never in the URL");
    const quiet = console.error;
    console.error = () => {};
    try {
      globalThis.fetch = (async () => new Response("denied", { status: 403 })) as typeof fetch;
      assert.equal(await fetchGoogleReviews(env), null, "HTTP error: call to action");
      globalThis.fetch = (async () => {
        throw new DOMException("timeout", "TimeoutError");
      }) as typeof fetch;
      assert.equal(await fetchGoogleReviews(env), null, "timeout: call to action");
    } finally {
      console.error = quiet;
    }
    let called = false;
    globalThis.fetch = (async () => {
      called = true;
      return new Response("{}");
    }) as typeof fetch;
    assert.equal(await fetchGoogleReviews({}), null);
    assert.equal(called, false, "not configured: Google is never called");
  } finally {
    globalThis.fetch = realFetch;
  }
  console.log("   ✓ rating/count only when Google returns them; incomplete reviews dropped; errors → no data");
}

console.log("3. Reviews section: after the FAQs, a call to action without data...");
{
  const home = read("src/app/page.tsx");
  assert.match(home, /<FaqSection \/>\s*<GoogleReviews \/>\s*<\/main>/, "right after the FAQs, before the footer");
  assert.equal(home.split("<GoogleReviews").length - 1, 1);
  const section = read("src/components/reviews/GoogleReviews.tsx");
  assert.match(section, /What Our Customers Say/);
  assert.match(section, /Read All Reviews on Google/);
  assert.match(section, /target="_blank"\s+rel="noopener noreferrer"/);
  assert.match(section, /\{data \? <Summary data=\{data\} \/> : null\}/, "rating and count only with verified data");
  assert.match(section, /hasCards \? \([\s\S]*data-reviews-cta/, "no reviews at all: a call to action");
  assert.doesNotMatch(section, /\b(4\.\d|5\.0)\b.*stars|reviews: \[\{/, "no hard-coded rating or reviews in the section");
  assert.match(section, /Discover why customers love Luftansa Fragrances\./);
  assert.match(section, /\[\.\.\.live\.map\(fromLive\), \.\.\.suppliedReviewsNotIn\(live, supplied\)\.map\(fromSupplied\)\]/, "live reviews first, supplied ones after, never twice");
  assert.match(section, /review\.source === "live" \? "Live from Google" : "Google review"/, "supplied reviews are labelled apart from live API results");
  assert.match(section, /data-reviews-note/, "and explained (shown as written, dates as collected)");
  assert.match(section, /<ReviewsCarousel label=/, "horizontal carousel");
  const carousel = read("src/components/reviews/ReviewsCarousel.tsx");
  assert.match(carousel, /^"use client";/, "only the carousel controls ship script");
  assert.match(carousel, /snap-x snap-mandatory/, "native swipe / trackpad scrolling with snap points");
  assert.match(carousel, /behavior: reduced \? "auto" : "smooth"/, "smooth, unless reduced motion");
  assert.match(carousel, /\$\{view\.pages > 1 \? "" : "invisible"\}/, "controls row always reserved: no layout shift");
  assert.doesNotMatch(carousel, /setInterval|setTimeout/, "never moves by itself");
  console.log("   ✓ placement; live data, supplied reviews or call to action; Google link opens in a new tab");
}

console.log("3b. Supplied customer reviews: exactly as supplied, linked, never duplicated...");
{
  assert.equal(SUPPLIED_REVIEWS.length, 6, "the six supplied reviews, no more");
  assert.deepEqual(SUPPLIED_REVIEWS.map((r) => [r.author, r.date, r.profileInfo]), [
    ["Umar Farooq", "3 months ago", "Local Guide · 24 reviews · 51 photos"],
    ["Mohammed", "9 months ago", "3 reviews · 1 photo"],
    ["Syed ghous Syed ghous", "4 months ago", "1 review"],
    ["Shaik Imran", "Edited 9 months ago", "1 review · 2 photos"],
    ["shaik Nayab", "4 months ago", "Local Guide · 6 reviews · 27 photos"],
    ["Esaak Shaik", "8 months ago", "1 review · 1 photo"],
  ]);
  assert.deepEqual(SUPPLIED_REVIEWS.map((r) => contributorId(r.profileUrl)), ["111835625162512726897", "106847839982613378676", "108808838929758198396", "103681070932641819659", "100783037797693361683", "113146997388417976094"]);
  for (const r of SUPPLIED_REVIEWS) assert.equal(r.profileUrl, `https://www.google.com/maps/contrib/${contributorId(r.profileUrl)}/reviews?hl=en-GB`, `${r.author}: supplied profile link`);
  assert.ok(SUPPLIED_REVIEWS.every((r) => r.rating === 5));
  assert.equal(SUPPLIED_REVIEWS[0].text, "Great experience at Luftansa Fragrance! The fragrances are amazing, long-lasting, and there’s a great variety to choose from. Friendly service and reasonable prices. Definitely worth visiting! ⭐⭐⭐⭐⭐", "wording, apostrophe and emoji kept");
  assert.equal(SUPPLIED_REVIEWS[3].text, "Arabian honey 🍯 Is Best fragrance in my collection of luftansa perfume");
  assert.equal(SUPPLIED_REVIEWS[4].text, "Good quality fragrance in kadala and reasonable price Highly recommend...", "not corrected");
  assert.deepEqual(SUPPLIED_REVIEWS.filter((r) => r.reactions).map((r) => [r.author, r.reactions!.emoji, r.reactions!.count]), [["Syed ghous Syed ghous", "❤️", 2]], "reactions only where supplied");
  // Never shown twice next to live results: same contributor, or same name when the live review has no profile link.
  const liveSame = [{ author: "U. Farooq", authorUrl: "https://www.google.com/maps/contrib/111835625162512726897/reviews" }, { author: "mohammed" }];
  assert.deepEqual(suppliedReviewsNotIn(liveSame).map((r) => r.author), ["Syed ghous Syed ghous", "Shaik Imran", "shaik Nayab", "Esaak Shaik"]);
  assert.equal(suppliedReviewsNotIn([{ author: "Mohammed", authorUrl: "https://www.google.com/maps/contrib/1" }]).length, 6, "a different contributor with the same name is a different reviewer");
  assert.equal(suppliedReviewsNotIn([]).length, 6);
  assert.doesNotMatch(read("src/data/customer-reviews.ts"), /photoUrl|avatar|userRatingCount|reviewCount/, "no invented photos or totals");
  console.log("   ✓ six reviews kept verbatim with their profile links; deduplicated against live results");
}

console.log("4. Images: LCP first, nothing else ahead of it...");
{
  const hero = read("src/components/hero/hero-image.tsx");
  assert.match(hero, /return priority \? \{ \.\.\.props, fetchPriority: "high" as const \} : props;/, "priority hero image: fetchpriority=high (React preloads a plain <img> with it)");
  assert.match(hero, /if \(img\.fetchPriority !== "high"\) return null;\s+return <link rel="preload" as="image" href=\{img\.src\} imageSrcSet=\{img\.srcSet\} imageSizes=\{img\.sizes\} media=\{media\} fetchPriority="high" \/>;/, "art-directed: a media-limited high-priority preload element");
  const banner = read("src/components/hero/HeroBanner.tsx");
  const slides = read("src/components/hero/HeroSlides.tsx");
  const section = read("src/components/hero/HeroSection.tsx");
  for (const [name, src] of [["hero-image", hero], ["HeroBanner", banner], ["HeroSlides", slides], ["HeroSection", section]]) {
    // A preload() call in a Server Component rides in the RSC payload: every page prefetching "/" downloaded the hero.
    assert.doesNotMatch(src.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, ""), /\bpreload\(|from "react-dom"/,`${name}: no ReactDOM.preload (it leaked the hero download to other pages)`);
  }
  // One image component for every variant (one image, or desktop + mobile), all through heroImageProps.
  assert.equal(banner.match(/heroImageProps\(/g)?.length, 1, "every hero image variant goes through it");
  assert.equal(banner.match(/<HeroImage\s/g)?.length, 3, "…via HeroImage: one shared image, or the desktop and mobile images");
  assert.equal(banner.match(/<HeroPreload img=\{props\} media=\{hideOn === "phone" \? WIDER : PHONE\} \/>/g)?.length, 1, "each art-directed <picture> preloads only where shown (one shared HeroImage)");
  assert.match(banner, /if \(!hideOn\) return img;/, "one image for every screen: a plain <img>, preloaded by React from its fetchpriority");
  assert.match(slides, /<HeroPreload img=\{img\} media=\{hideOn === "phone" \? widerQuery : phoneQuery\} \/>/);
  assert.doesNotMatch(banner, /getImageProps\(\{ src, alt, (fill: true|\.\.\.reserve), sizes: "100vw"/, "no unprioritised copy left");
  assert.match(section, /heroImg\(view\.desktop\.imageSrc, view\.desktop\.alt, i === 0\)/, "slides: only the first is prioritised");
  assert.match(section, /heroImg\(view\.mobile\.imageSrc, view\.mobile\.alt, i === 0\)/);
  assert.match(read("src/components/collection/ProductGrid.tsx"), /priority=\{i === 0\}/, "listings: the first photo only");
  assert.match(read("src/components/collection/ProductCard.tsx"), /priority \? \{ priority: true, fetchPriority: "high" as const \} : \{\}/);
  const footer = read("src/components/footer/SiteFooter.tsx");
  const header = read("src/components/header/BrandLogo.tsx");
  for (const attr of [/quality=\{85\}/, /sizes="\(min-width: 1024px\) 150px, 100px"/]) {
    assert.match(header, attr);
    assert.match(footer, attr, "footer logo reuses the header's file");
  }
  console.log("   ✓ hero/first slide/first listing photo prioritised; one logo download");
}

console.log("5. Image sizes and caching...");
{
  assert.deepEqual([...IMAGE_DEVICE_SIZES], [640, 750, 828, 1080, 1200, 1440, 1536, 1920, 2048, 3840]);
  assert.equal(snapWidth(1536), 1536, "768px tablets at 2x: no 1920px file");
  assert.ok((IMAGE_WIDTHS as readonly number[]).includes(1440));
  assert.equal(snapWidth(1440), 1440, "1440px laptops: no 1920px file");
  assert.match(read("next.config.ts"), /deviceSizes: \[\.\.\.IMAGE_DEVICE_SIZES\]/, "next/image asks only for widths /media serves");
  assert.equal(mediaCacheControl("hero/2026-11/1796045407230-luftansa.png"), MEDIA_IMMUTABLE_CACHE_CONTROL);
  assert.equal(mediaCacheControl("products/black-velvet/main/1795762928650-x.webp"), MEDIA_IMMUTABLE_CACHE_CONTROL);
  assert.equal(mediaCacheControl("logo/logo.jpeg"), MEDIA_CACHE_CONTROL, "fixed keys: short cache");
  assert.equal(mediaCacheControl("products/x/main/123-x.png"), MEDIA_CACHE_CONTROL, "not a timestamp: short cache");
  assert.match(MEDIA_IMMUTABLE_CACHE_CONTROL, /immutable/);

  // In-memory variant cache: a second request is not resized again, and HEAD/304 still work.
  const png = await sharp({ create: { width: 900, height: 600, channels: 3, background: { r: 40, g: 90, b: 160 } } }).png().toBuffer();
  const root = await mkdtemp(path.join(tmpdir(), "luftansa-s7-"));
  try {
    const storage = new LocalMediaStorage(root);
    const key = "hero/2026-12/1796500000000-stage7-test.png";
    await mkdir(path.dirname(path.join(root, key)), { recursive: true });
    await writeFile(path.join(root, key), png);
    const get = () => serveMediaVariant(new Request(`https://x.test/media/${key}`), key, storage, { width: 384, quality: 75 });
    const before = variantCacheStats().entries;
    const [a, b] = await Promise.all([get(), get()]);
    const bytesA = new Uint8Array(await a.arrayBuffer());
    assert.deepEqual(bytesA, new Uint8Array(await b.arrayBuffer()), "concurrent requests: same copy");
    assert.equal(variantCacheStats().entries, before + 1, "kept once");
    const c = await get();
    assert.deepEqual(new Uint8Array(await c.arrayBuffer()), bytesA, "served from memory");
    assert.equal(c.headers.get("cache-control"), MEDIA_IMMUTABLE_CACHE_CONTROL);
    assert.equal((await sharp(bytesA).metadata()).width, 384);
    assert.ok(variantCacheStats().bytes <= 48 * 1024 * 1024);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
  assert.match(read("src/lib/media/resize.ts"), /const cacheId = etag \? `\$\{key\}\\n\$\{etag\}` : undefined;/, "keyed by the file's ETag");
  console.log("   ✓ 1440px width; year-long cache for timestamped uploads; bounded in-memory copies");
}

console.log("6. Story link and carousel...");
{
  assert.match(read("src/components/story/BrandStory.tsx"), /<Link href=\{cta\.href\}/);
  assert.doesNotMatch(read("src/components/story/BrandStory.tsx"), /coming soon/i);
  console.log("   ✓ (details in brand-story and explore-notes tests)");
}

console.log("All Stage 7 tests passed.");
