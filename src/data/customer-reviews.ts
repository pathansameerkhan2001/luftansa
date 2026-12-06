/**
 * Customer reviews supplied by the business owner from the business's Google
 * reviews (supplied in December 2026). Kept exactly as supplied: names, wording,
 * emoji, dates and profile links are not edited, corrected or added to.
 *
 * These are NOT live Google data: they are not fetched or verified by the
 * Places API, and the dates are relative to when they were copied ("3 months
 * ago" does not update). The homepage labels them as such and shows them next
 * to (never instead of) any live reviews from the Places API integration
 * (src/lib/reviews/google-reviews.ts), skipping any that the live results
 * already contain.
 *
 * Nothing else is recorded about these reviews: no photos, ratings totals or
 * reactions beyond those supplied.
 */

export interface SuppliedReview {
  author: string;
  /** The reviewer's Google Maps contributor page, as supplied. */
  profileUrl: string;
  /** As shown on Google, e.g. "Local Guide · 24 reviews · 51 photos". */
  profileInfo?: string;
  rating: 5;
  /** As shown on Google when the review was copied, e.g. "3 months ago". */
  date: string;
  text: string;
  /** Reactions shown on Google, only where supplied. */
  reactions?: { emoji: string; label: string; count: number };
}

export const SUPPLIED_REVIEWS: readonly SuppliedReview[] = [
  {
    author: "Umar Farooq",
    profileUrl: "https://www.google.com/maps/contrib/111835625162512726897/reviews?hl=en-GB",
    profileInfo: "Local Guide · 24 reviews · 51 photos",
    rating: 5,
    date: "3 months ago",
    text: "Great experience at Luftansa Fragrance! The fragrances are amazing, long-lasting, and there’s a great variety to choose from. Friendly service and reasonable prices. Definitely worth visiting! ⭐⭐⭐⭐⭐",
  },
  {
    author: "Mohammed",
    profileUrl: "https://www.google.com/maps/contrib/106847839982613378676/reviews?hl=en-GB",
    profileInfo: "3 reviews · 1 photo",
    rating: 5,
    date: "9 months ago",
    text: "Luftansa Fragrances is a budget-friendly perfume brand that has gained a strong local following, particularly in the Kadapa region of Andhra Pradesh. It is highly rated for its value-for-money proposition and traditional scent profiles.",
  },
  {
    author: "Syed ghous Syed ghous",
    profileUrl: "https://www.google.com/maps/contrib/108808838929758198396/reviews?hl=en-GB",
    profileInfo: "1 review",
    rating: 5,
    date: "4 months ago",
    text: "I purchased the white oud quality wise is super small and long-lasting I seen quality same in Qatar next in luftansa fragrance kadapa",
    reactions: { emoji: "❤️", label: "heart", count: 2 },
  },
  {
    author: "Shaik Imran",
    profileUrl: "https://www.google.com/maps/contrib/103681070932641819659/reviews?hl=en-GB",
    profileInfo: "1 review · 2 photos",
    rating: 5,
    date: "Edited 9 months ago",
    text: "Arabian honey 🍯 Is Best fragrance in my collection of luftansa perfume",
  },
  {
    author: "shaik Nayab",
    profileUrl: "https://www.google.com/maps/contrib/100783037797693361683/reviews?hl=en-GB",
    profileInfo: "Local Guide · 6 reviews · 27 photos",
    rating: 5,
    date: "4 months ago",
    text: "Good quality fragrance in kadala and reasonable price Highly recommend...",
  },
  {
    author: "Esaak Shaik",
    profileUrl: "https://www.google.com/maps/contrib/113146997388417976094/reviews?hl=en-GB",
    profileInfo: "1 review · 1 photo",
    rating: 5,
    date: "8 months ago",
    text: "Luxury perfume house in kadapa with best quality products in perfume industries",
  },
];

/** The Google contributor id in a profile link (…/maps/contrib/<id>…), for matching live reviews. */
export function contributorId(url: string | undefined): string | undefined {
  return url?.match(/\/maps\/contrib\/(\d+)/)?.[1];
}

const normalName = (name: string) => name.normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase();

/**
 * The supplied reviews that the live Places API results do not already show
 * (same Google contributor, or the same name when the live review has no
 * profile link), so no review appears twice. Pure.
 */
export function suppliedReviewsNotIn(live: readonly { author: string; authorUrl?: string }[], supplied: readonly SuppliedReview[] = SUPPLIED_REVIEWS): SuppliedReview[] {
  const ids = new Set(live.map((r) => contributorId(r.authorUrl)).filter(Boolean));
  const names = new Set(live.filter((r) => !contributorId(r.authorUrl)).map((r) => normalName(r.author)));
  return supplied.filter((r) => !ids.has(contributorId(r.profileUrl)) && !names.has(normalName(r.author)));
}
