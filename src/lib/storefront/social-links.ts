/**
 * Social links for the product page's assistance panel (pure, no I/O).
 *
 * Only confirmed links are used, never invented ones:
 *   - WhatsApp: the confirmed store number (src/data/store.ts, CONTACT).
 *   - Instagram: SOCIAL_LINKS.instagram (src/data/store.ts) when set, otherwise
 *     the profile link the admin saved in Admin → Instagram Reels
 *     ("instagramProfileUrl"). With neither, there is no Instagram button.
 */
import { isInstagramProfileUrl, reelsSectionPayloadSchema } from "@/lib/cms/modules/reels";

interface PublishedLike {
  source: "cms" | "fallback";
  items: readonly { payload: unknown }[];
}

/** The confirmed Instagram profile URL, or undefined when none is configured. */
export function resolveInstagramProfileUrl(configured: string | undefined, reelsSection: PublishedLike | null): string | undefined {
  if (configured && isInstagramProfileUrl(configured)) return configured.trim();
  // Only a profile the admin actually saved (a published record), never the built-in defaults.
  if (!reelsSection || reelsSection.source !== "cms") return undefined;
  const parsed = reelsSectionPayloadSchema.safeParse(reelsSection.items[0]?.payload);
  return parsed.success ? parsed.data.instagramProfileUrl : undefined;
}

/** Prefilled WhatsApp message for fragrance assistance from a product page. */
export function fragranceAssistanceMessage(productName: string): string {
  return `Hello Luftansa, I would like some help choosing a fragrance. I am looking at ${productName}.`;
}
