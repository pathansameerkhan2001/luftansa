/**
 * Google reviews for the homepage "What Our Customers Say" section.
 *
 * Data source: the official Google Places API (New), Place Details
 * (https://developers.google.com/maps/documentation/places/web-service/place-details),
 * called on the server only. Nothing is scraped, and nothing is ever invented:
 * without a working, authorised integration the section shows a call to action
 * that opens the business's Google reviews instead of any review content.
 *
 * Configuration (server environment only, never NEXT_PUBLIC_):
 *   GOOGLE_PLACES_API_KEY  an API key restricted to the Places API (New)
 *   GOOGLE_PLACE_ID        the business's Place ID (ChIJ…)
 * Both must be set, or the integration stays off.
 *
 * Pure helpers (parsing, URLs) are exported for tests; fetchGoogleReviews()
 * does the network call with a short timeout and never throws.
 */
import "server-only";
import { z } from "zod";

/**
 * The Google page the owner supplied (search results with the business's reviews panel open),
 * reduced to the parts that select the business and its reviews (search tracking parameters dropped).
 */
export const GOOGLE_REVIEWS_PAGE_URL = "https://www.google.com/search?q=lufthansa+frangues+kadapa#lrd=0x3bb371f38810abef:0x999a9521b04316ad,1,,,,";

/** Places API (New) endpoint. A different base is accepted only outside Vercel production (local mock server for tests). */
const PLACES_API_BASE = "https://places.googleapis.com/v1";
/** Only the fields the section shows (Place Details bills by field). */
export const PLACES_FIELD_MASK = "rating,userRatingCount,reviews,googleMapsUri";
const TIMEOUT_MS = 3500;
/** How long a fetched result is reused before Google is asked again (seconds). */
export const REVIEWS_REVALIDATE_SECONDS = 3600;

export interface GoogleReview {
  author: string;
  /** The reviewer's Google Maps profile (Google requires the author to be attributed). */
  authorUrl?: string;
  rating: number;
  text: string;
  /** As Google words it, e.g. "2 months ago". */
  relativeTime?: string;
  /** ISO date. */
  publishTime?: string;
  /** The review on Google Maps. */
  url?: string;
}

export interface GoogleReviewsData {
  rating: number;
  reviewCount: number;
  reviews: GoogleReview[];
  /** Where "Read All Reviews on Google" leads (the business on Google Maps when the API provides it). */
  url: string;
}

export interface GoogleReviewsConfig {
  apiKey: string;
  placeId: string;
  apiBase: string;
}

/** The integration's settings, or null while it is not configured (pure: pass process.env). */
export function googleReviewsConfig(env: Record<string, string | undefined>): GoogleReviewsConfig | null {
  const apiKey = env.GOOGLE_PLACES_API_KEY?.trim();
  const placeId = env.GOOGLE_PLACE_ID?.trim();
  if (!apiKey || !placeId || !/^[A-Za-z0-9_-]{10,300}$/.test(placeId)) return null;
  const override = env.GOOGLE_PLACES_API_BASE?.trim();
  const production = env.VERCEL_ENV === "production";
  const apiBase = override && !production && /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(override) ? override : PLACES_API_BASE;
  return { apiKey, placeId, apiBase };
}

/** An https link, or nothing (a malformed or non-https link is dropped, never shown). */
const https = z
  .string()
  .url()
  .refine((u) => u.startsWith("https://"), "https only")
  .optional()
  .catch(undefined);

/** One review. Parsed on its own: a malformed review is left out without losing the others. */
const reviewSchema = z.object({
  rating: z.number().min(1).max(5).optional().catch(undefined),
  relativePublishTimeDescription: z.string().optional().catch(undefined),
  publishTime: z.string().optional().catch(undefined),
  googleMapsUri: https,
  text: z.object({ text: z.string() }).optional().catch(undefined),
  originalText: z.object({ text: z.string() }).optional().catch(undefined),
  authorAttribution: z.object({ displayName: z.string().optional().catch(undefined), uri: https }).optional().catch(undefined),
});

/** Rating and count must be valid, or there is no data at all. */
const placeSchema = z.object({
  rating: z.number().min(1).max(5).optional(),
  userRatingCount: z.number().int().min(0).optional(),
  googleMapsUri: https,
  reviews: z.array(z.unknown()).optional().catch(undefined),
});

/**
 * The section's data from a Place Details response (pure), or null when it
 * does not carry a verified rating and review count. Reviews without an
 * author, rating or text are left out; nothing is filled in.
 */
export function parsePlaceDetails(json: unknown): GoogleReviewsData | null {
  const parsed = placeSchema.safeParse(json);
  if (!parsed.success) return null;
  const p = parsed.data;
  if (p.rating === undefined || p.userRatingCount === undefined || p.userRatingCount === 0) return null;
  const reviews: GoogleReview[] = (p.reviews ?? []).flatMap((raw) => {
    const one = reviewSchema.safeParse(raw);
    if (!one.success) return [];
    const r = one.data;
    const author = r.authorAttribution?.displayName?.trim();
    const text = (r.text?.text ?? r.originalText?.text ?? "").trim();
    if (!author || !text || r.rating === undefined) return [];
    return [
      {
        author,
        ...(r.authorAttribution?.uri ? { authorUrl: r.authorAttribution.uri } : {}),
        rating: r.rating,
        text,
        ...(r.relativePublishTimeDescription ? { relativeTime: r.relativePublishTimeDescription } : {}),
        ...(r.publishTime && !Number.isNaN(Date.parse(r.publishTime)) ? { publishTime: new Date(r.publishTime).toISOString() } : {}),
        ...(r.googleMapsUri ? { url: r.googleMapsUri } : {}),
      },
    ];
  });
  return {
    rating: Math.round(p.rating * 10) / 10,
    reviewCount: p.userRatingCount,
    reviews: reviews.slice(0, 6),
    url: p.googleMapsUri ?? GOOGLE_REVIEWS_PAGE_URL,
  };
}

/**
 * Fetches the reviews (server only; the key is sent in a header, never to the
 * browser). Returns null when not configured, on timeout, on any HTTP or
 * parsing error: the section then shows its call to action, and the homepage
 * never fails because of Google.
 */
export async function fetchGoogleReviews(env: Record<string, string | undefined> = process.env): Promise<GoogleReviewsData | null> {
  const config = googleReviewsConfig(env);
  if (!config) return null;
  try {
    const res = await fetch(`${config.apiBase}/places/${encodeURIComponent(config.placeId)}?languageCode=en`, {
      headers: { "X-Goog-Api-Key": config.apiKey, "X-Goog-FieldMask": PLACES_FIELD_MASK },
      signal: AbortSignal.timeout(TIMEOUT_MS),
      next: { revalidate: REVIEWS_REVALIDATE_SECONDS, tags: ["google-reviews"] },
    });
    if (!res.ok) {
      console.error("[google-reviews] Places API responded", res.status);
      return null;
    }
    return parsePlaceDetails(await res.json());
  } catch (error) {
    console.error("[google-reviews] Places API unavailable:", (error as Error).name);
    return null;
  }
}
