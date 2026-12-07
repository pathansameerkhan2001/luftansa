import { ArrowUpRight, MessageSquareQuote } from "lucide-react";
import { SUPPLIED_REVIEWS, suppliedReviewsNotIn, type SuppliedReview } from "@/data/customer-reviews";
import { fetchGoogleReviews, GOOGLE_REVIEWS_PAGE_URL, type GoogleReview, type GoogleReviewsData } from "@/lib/reviews/google-reviews";
import { ReviewsCarousel } from "./ReviewsCarousel";

/** Google's "G" mark (attribution for content from Google; brand colours as supplied by Google). */
function GoogleMark({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 48 48" aria-hidden="true" className={className}>
      <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
      <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
      <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
      <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
    </svg>
  );
}

/** Five stars filled to `rating` (e.g. 4.6), announced as text. */
function Stars({ rating, size = "size-4" }: { rating: number; size?: string }) {
  const pct = Math.max(0, Math.min(100, (rating / 5) * 100));
  const row = (cls: string) => (
    <span className={`flex gap-0.5 ${cls}`}>
      {Array.from({ length: 5 }, (_, i) => (
        <svg key={i} viewBox="0 0 20 20" aria-hidden="true" className={`${size} shrink-0`}>
          <path fill="currentColor" d="M10 1.6l2.6 5.3 5.8.8-4.2 4.1 1 5.8L10 14.9l-5.2 2.7 1-5.8L1.6 7.7l5.8-.8z" />
        </svg>
      ))}
    </span>
  );
  return (
    <span role="img" aria-label={`Rated ${rating} out of 5`} className="relative inline-flex">
      {row("text-brand-gold/25")}
      <span className="absolute inset-y-0 left-0 overflow-hidden" style={{ width: `${pct}%` }}>
        {row("text-brand-gold")}
      </span>
    </span>
  );
}

const dateLabel = (r: GoogleReview) =>
  r.relativeTime ?? (r.publishTime ? new Intl.DateTimeFormat("en-IN", { month: "long", year: "numeric" }).format(new Date(r.publishTime)) : undefined);

/**
 * One card for both sources, kept apart by `source`:
 *   - "live": returned by the Places API just now (verified by Google);
 *   - "supplied": provided by the business (src/data/customer-reviews.ts), shown exactly as supplied.
 */
interface ReviewCardView {
  source: "live" | "supplied";
  author: string;
  authorUrl?: string;
  profileInfo?: string;
  rating: number;
  date?: string;
  text: string;
  reactions?: SuppliedReview["reactions"];
}

const fromLive = (r: GoogleReview): ReviewCardView => ({ source: "live", author: r.author, authorUrl: r.authorUrl, rating: r.rating, date: dateLabel(r), text: r.text });
const fromSupplied = (r: SuppliedReview): ReviewCardView => ({
  source: "supplied",
  author: r.author,
  authorUrl: r.profileUrl,
  profileInfo: r.profileInfo,
  rating: r.rating,
  date: r.date,
  text: r.text,
  reactions: r.reactions,
});

function ReviewCard({ review, index, total }: { review: ReviewCardView; index: number; total: number }) {
  const initial = review.author.charAt(0).toUpperCase();
  return (
    <li
      className="flex w-full shrink-0 snap-start sm:w-[calc((100%-1.25rem)/2)] lg:w-[calc((100%-3rem)/3)]"
      aria-roledescription="slide"
      aria-label={`${index + 1} of ${total}`}
      data-review-card
      data-review-source={review.source}
    >
      <figure className="flex w-full flex-col rounded-[20px] border border-brand-gold/25 bg-white p-6 shadow-[0_1px_2px_rgba(23,23,23,0.04),0_16px_34px_-22px_rgba(60,45,20,0.35)] sm:p-7">
        <div className="flex items-center justify-between gap-3">
          <Stars rating={review.rating} />
          <span className="inline-flex items-center gap-1.5 text-[11.5px] font-medium text-brand-text/60">
            <GoogleMark className="size-4 shrink-0" />
            {review.source === "live" ? "Live from Google" : "Google review"}
          </span>
        </div>
        {review.date ? <p className="mt-2 text-[12.5px] text-brand-text/55">{review.date}</p> : null}
        {/* Exactly as written by the reviewer: never shortened (live reviews, which can be very long, are clamped). */}
        <blockquote className={`mt-3 flex-1 text-[14.5px] [overflow-wrap:anywhere] leading-relaxed text-brand-text/85 ${review.source === "live" ? "line-clamp-8" : ""}`}>“{review.text}”</blockquote>
        <figcaption className="mt-5 flex items-center gap-3 border-t border-brand-gold/15 pt-4">
          <span aria-hidden="true" className="flex size-9 shrink-0 items-center justify-center rounded-full bg-brand-cream font-serif text-[16px] font-semibold text-brand-black ring-1 ring-brand-gold/30">
            {initial}
          </span>
          <span className="min-w-0 flex-1">
            {review.authorUrl ? (
              <a href={review.authorUrl} target="_blank" rel="noopener noreferrer" className="block truncate text-[14px] font-semibold text-brand-black underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-gold" data-review-author>
                {review.author}
                <span className="sr-only"> (Google profile, opens in a new tab)</span>
              </a>
            ) : (
              <span className="block truncate text-[14px] font-semibold text-brand-black">{review.author}</span>
            )}
            {review.profileInfo ? <span className="block truncate text-[12px] text-brand-text/55">{review.profileInfo}</span> : null}
          </span>
          {review.reactions ? (
            <span className="shrink-0 rounded-full bg-brand-cream px-2.5 py-1 text-[12.5px] text-brand-text/75 ring-1 ring-brand-gold/20" data-review-reactions>
              <span aria-hidden="true">
                {review.reactions.emoji} {review.reactions.count}
              </span>
              <span className="sr-only">
                {review.reactions.count} {review.reactions.label} reactions on Google
              </span>
            </span>
          ) : null}
        </figcaption>
      </figure>
    </li>
  );
}

function Summary({ data }: { data: GoogleReviewsData }) {
  return (
    <div className="mx-auto mt-8 flex w-fit flex-wrap items-center justify-center gap-x-4 gap-y-2 rounded-full border border-brand-gold/30 bg-white/80 px-5 py-2.5" data-reviews-summary>
      <GoogleMark className="size-5" />
      <span className="font-serif text-[26px] leading-none font-semibold text-brand-black">{data.rating.toFixed(1)}</span>
      <Stars rating={data.rating} size="size-[18px]" />
      <span className="text-[13px] text-brand-text/70">
        {data.reviewCount.toLocaleString("en-IN")} {data.reviewCount === 1 ? "review" : "reviews"} on Google
      </span>
    </div>
  );
}

/**
 * "What Our Customers Say" (homepage, after the FAQs). Server Component.
 *
 *   - Google Places API configured and answering: the verified Google rating,
 *     review count and up to six reviews as published on Google (attributed,
 *     marked "Live from Google").
 *   - The customer reviews supplied by the business (src/data/customer-reviews.ts),
 *     exactly as supplied and marked "Google review", after any live ones and
 *     without any the live results already show. They never add to the rating
 *     or review count, which only ever come from Google.
 *   - Neither (no supplied reviews, no live data): an invitation to read the
 *     reviews on Google instead. Nothing is invented.
 *
 * Cards: a horizontal carousel (ReviewsCarousel). "Read All Reviews on Google"
 * opens the business's Google reviews.
 */
export async function GoogleReviews({ supplied = SUPPLIED_REVIEWS }: { supplied?: readonly SuppliedReview[] } = {}) {
  const data = await fetchGoogleReviews();
  const href = data?.url ?? GOOGLE_REVIEWS_PAGE_URL;
  const live = data?.reviews ?? [];
  const cards: ReviewCardView[] = [...live.map(fromLive), ...suppliedReviewsNotIn(live, supplied).map(fromSupplied)];
  const hasCards = cards.length > 0;
  const hasSupplied = cards.some((c) => c.source === "supplied");
  return (
    <section aria-labelledby="reviews-heading" className="cv-auto relative bg-brand-ivory" data-google-reviews={data ? "live" : hasCards ? "supplied" : "link"}>
      <div className="mx-auto max-w-7xl px-4 py-14 sm:px-8 sm:py-20" data-reveal>
        <p className="flex items-center justify-center gap-4 text-[11px] font-semibold tracking-[0.34em] text-[#7a5a2b] uppercase sm:text-[12px]">
          <span aria-hidden="true" className="h-px w-10 bg-brand-gold/60 sm:w-14" />
          Google Reviews
          <span aria-hidden="true" className="h-px w-10 bg-brand-gold/60 sm:w-14" />
        </p>
        <h2 id="reviews-heading" className="mt-3 text-center font-serif text-[32px] leading-tight font-semibold text-brand-black sm:text-[40px] lg:text-[44px]">
          What Our Customers Say
        </h2>
        <p className="mx-auto mt-3 max-w-xl text-center text-[15px] leading-relaxed text-brand-text/75 sm:text-[16px]">
          Discover why customers love Luftansa Fragrances.
        </p>

        {data ? <Summary data={data} /> : null}

        {hasCards ? (
          <div className="mt-10">
            <ReviewsCarousel label="Customer reviews on Google">
              {cards.map((r, i) => (
                <ReviewCard key={`${r.source}-${r.author}-${i}`} review={r} index={i} total={cards.length} />
              ))}
            </ReviewsCarousel>
            {hasSupplied ? (
              // The supplied reviews are not fetched from Google: say so, and that their dates are as collected.
              <p className="mx-auto mt-4 max-w-2xl text-center text-[12px] leading-relaxed text-brand-text/55" data-reviews-note>
                Reviews marked “Google review” were posted by our customers on Google and are shown exactly as written; dates are as at the time they were collected.
              </p>
            ) : null}
          </div>
        ) : (
          <div className="mx-auto mt-10 flex max-w-2xl flex-col items-center rounded-[24px] border border-brand-gold/30 bg-white px-6 py-9 text-center shadow-[0_1px_2px_rgba(23,23,23,0.04),0_18px_40px_-26px_rgba(60,45,20,0.4)] sm:px-10" data-reviews-cta>
            <span className="flex items-center gap-3">
              <GoogleMark className="size-8" />
              <MessageSquareQuote aria-hidden="true" className="size-7 text-brand-gold" strokeWidth={1.4} />
            </span>
            <p className="mt-4 font-serif text-[22px] leading-snug font-semibold text-brand-black sm:text-[24px]">See what customers say about Luftansa Fragrances</p>
            <p className="mt-2 max-w-md text-[14.5px] leading-relaxed text-brand-text/70">
              Ratings and reviews from our customers in Kadapa and beyond are on our Google Business Profile. You can add your own there too.
            </p>
          </div>
        )}

        <div className="mt-9 flex justify-center">
          <a
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            className="group inline-flex min-h-12 items-center gap-2 rounded-full bg-brand-black px-5 text-[11.5px] font-semibold tracking-[0.1em] whitespace-nowrap text-white uppercase min-[400px]:gap-2.5 min-[400px]:px-7 min-[400px]:text-[12.5px] min-[400px]:tracking-[0.16em] transition-[background-color,scale] duration-300 hover:bg-[#3a3833] active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-brand-gold motion-reduce:transition-none"
            data-reviews-link
          >
            Read All Reviews on Google
            <ArrowUpRight aria-hidden="true" className="size-4 transition-transform duration-300 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 motion-reduce:transition-none" strokeWidth={1.75} />
            <span className="sr-only">(opens Google in a new tab)</span>
          </a>
        </div>
      </div>
    </section>
  );
}
