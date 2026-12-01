/**
 * Instagram Reels CMS modules (Phase 4), on the existing CMS foundation:
 *
 *   "reels-section"  single record: heading, supporting text, Instagram profile.
 *                    Deactivating it hides the homepage section.
 *   "reels"          list: one entry per Reel. Publishing = Active, Deactivate =
 *                    Inactive; order is the CMS display order.
 *
 * A Reel is text plus its Instagram link (and optionally a linked product and
 * a custom thumbnail image): no video is stored. The homepage shows the
 * thumbnail, or a branded tile without one, opening the Reel on Instagram (no
 * Instagram scripts or cookies on the site). The thumbnail is a Media Library
 * key, so the Media Library's "where used" check keeps it from being deleted
 * while a Reel uses it; removing it from a Reel only drops the reference. Nothing is
 * hard-coded on the homepage: with no active Reels (or a deactivated section,
 * or a database problem) the section is hidden.
 */
import { z } from "zod";
import type { CmsModuleDefinition } from "../schemas";
import { CENTER_FOCAL, focalPointSchema, mediaKeySchema, optionalTextSchema, type FocalPoint } from "../fields";
import { idSchema } from "@/lib/db/schemas";

export const MAX_REELS = 24;

/* ------------------------------------------------------------ validation --- */

const INSTAGRAM_HOSTS = new Set(["instagram.com", "www.instagram.com"]);

/** A Reel or post permalink: https://www.instagram.com/reel/<code>/ (also /reels/, /p/, /tv/). */
export function isInstagramReelUrl(value: string): boolean {
  try {
    const u = new URL(value.trim());
    return u.protocol === "https:" && INSTAGRAM_HOSTS.has(u.hostname) && /^\/(reel|reels|p|tv)\/[A-Za-z0-9_-]{5,64}\/?$/.test(u.pathname) && !u.username && !u.password;
  } catch {
    return false;
  }
}

/** An Instagram profile: https://www.instagram.com/<username>/ */
export function isInstagramProfileUrl(value: string): boolean {
  try {
    const u = new URL(value.trim());
    return u.protocol === "https:" && INSTAGRAM_HOSTS.has(u.hostname) && /^\/[A-Za-z0-9._]{1,30}\/?$/.test(u.pathname) && !/^\/(reel|reels|p|tv|explore|accounts)\/?$/.test(u.pathname);
  } catch {
    return false;
  }
}

const reelUrlSchema = z.string().trim().max(300, "Instagram link must be 300 characters or fewer").refine(isInstagramReelUrl, "Use the Reel's Instagram link, for example https://www.instagram.com/reel/ABC123xyz/");

/** Optional custom cover for the Reel card: a Media Library image and the part of it kept in view. */
export const reelThumbnailSchema = z
  .object({
    key: mediaKeySchema("image"),
    focal: focalPointSchema.default(CENTER_FOCAL),
  })
  .strict();
export type ReelThumbnail = z.infer<typeof reelThumbnailSchema>;

/**
 * Fields Reels had before the form was simplified (an uploaded or linked video
 * and a poster image). Stored Reels may still carry them: they are dropped when
 * read, so those Reels stay valid, and disappear from the database the next
 * time each Reel is saved or activated (the CMS stores the validated payload).
 */
const LEGACY_REEL_FIELDS = ["video", "poster"] as const;
const withoutLegacyFields = (value: unknown) => {
  if (!value || typeof value !== "object" || Array.isArray(value)) return value;
  const copy: Record<string, unknown> = { ...(value as Record<string, unknown>) };
  for (const k of LEGACY_REEL_FIELDS) delete copy[k];
  return copy;
};

export const reelPayloadSchema = z.preprocess(
  withoutLegacyFields,
  z
    .object({
      title: z.string().trim().min(1, "Enter a title").max(80, "Title must be 80 characters or fewer"),
      caption: optionalTextSchema(200, "Caption"),
      /** Small label above the title. */
      fragranceName: optionalTextSchema(80, "Fragrance name"),
      instagramUrl: reelUrlSchema,
      /** Optional linked product (its web address); a Shop link shows while the product is active. */
      productId: idSchema.optional(),
      /** Optional custom cover image (Media Library key). Reels saved before it existed simply have none. */
      thumbnail: reelThumbnailSchema.optional(),
    })
    .strict(),
);
export type ReelPayload = z.infer<typeof reelPayloadSchema>;
export type ReelPayloadInput = z.input<typeof reelPayloadSchema>;

export const reelsSectionPayloadSchema = z
  .object({
    heading: z.string().trim().min(1, "Enter a heading").max(80, "Heading must be 80 characters or fewer"),
    subtitle: optionalTextSchema(240, "Supporting text"),
    instagramProfileUrl: z.preprocess(
      (v) => (typeof v === "string" && v.trim() === "" ? undefined : v),
      z.string().trim().refine(isInstagramProfileUrl, "Use your Instagram profile link, for example https://www.instagram.com/luftansa/").optional(),
    ),
  })
  .strict();
export type ReelsSectionPayload = z.infer<typeof reelsSectionPayloadSchema>;

export const REELS_SECTION_MODULE = {
  id: "reels-section",
  label: "Instagram Reels section",
  kind: "singleton",
  payload: reelsSectionPayloadSchema as unknown as z.ZodType<Record<string, unknown>>,
} as const satisfies CmsModuleDefinition;

export const REELS_MODULE = {
  id: "reels",
  label: "Instagram Reels",
  kind: "list",
  maxEntries: MAX_REELS,
  payload: reelPayloadSchema as unknown as z.ZodType<Record<string, unknown>>,
} as const satisfies CmsModuleDefinition;

/** Section text until the admin saves their own. */
export const REELS_SECTION_DEFAULT: ReelsSectionPayload = {
  heading: "Luftansa Fragrance Moments",
  subtitle: "Reels, routines and real reviews from our Luftansa family.",
};

/* ------------------------------------------------------------ rendering --- */

export interface ReelView {
  id: string;
  title: string;
  caption?: string;
  fragranceName?: string;
  instagramUrl: string;
  /** Custom cover image; absent → the branded Luftansa tile. */
  thumbnail?: { src: string; position: string };
  /** Present only when the linked product is active on the storefront. */
  product?: { href: string; name: string };
}

export interface ReelsSectionView {
  heading: string;
  subtitle?: string;
  instagramProfileUrl?: string;
  reels: ReelView[];
}

interface PublishedLike<T> {
  source: "cms" | "fallback";
  items: readonly { id: string; payload: T }[];
}

const objectPosition = (f: FocalPoint) => `${f.x}% ${f.y}%`;

/**
 * A stored Reel as the homepage shows it. A thumbnail that is no longer valid
 * (e.g. its key left the allowed media folders) is dropped so the Reel still
 * shows with the branded tile, instead of the whole Reel disappearing.
 */
function parseReelForDisplay(payload: unknown): ReelPayload | null {
  const parsed = reelPayloadSchema.safeParse(payload);
  if (parsed.success) return parsed.data;
  if (!payload || typeof payload !== "object" || !("thumbnail" in payload)) return null;
  const rest: Record<string, unknown> = { ...(payload as Record<string, unknown>) };
  delete rest.thumbnail;
  const retry = reelPayloadSchema.safeParse(rest);
  return retry.success ? retry.data : null;
}

/**
 * What the homepage shows (pure). null = hide the section:
 * - the section was deactivated (published once, now inactive),
 * - no Reel is active (or every active Reel's stored content is invalid),
 * - the Reels could not be loaded (fallback source has no items).
 */
export function resolveReelsSection(
  section: PublishedLike<unknown>,
  reels: PublishedLike<unknown>,
  activeProducts: ReadonlyMap<string, { href: string; name: string }>,
  /** Resolves a Media Library key to its URL (getAssetUrl on the server). */
  toUrl: (key: string) => string,
): ReelsSectionView | null {
  // Section record: published → use it; never published → defaults; deactivated → hidden.
  let sectionPayload: ReelsSectionPayload = REELS_SECTION_DEFAULT;
  if (section.source === "cms") {
    const item = section.items[0];
    if (!item) return null; // deactivated by the admin
    const parsed = reelsSectionPayloadSchema.safeParse(item.payload);
    if (parsed.success) sectionPayload = parsed.data; // invalid stored text: keep the default wording
  }

  const views: ReelView[] = [];
  for (const item of reels.items) {
    const r = parseReelForDisplay(item.payload);
    if (!r) continue;
    views.push({
      id: item.id,
      title: r.title,
      caption: r.caption,
      fragranceName: r.fragranceName,
      instagramUrl: r.instagramUrl.trim(),
      thumbnail: r.thumbnail ? { src: toUrl(r.thumbnail.key), position: objectPosition(r.thumbnail.focal) } : undefined,
      product: r.productId ? activeProducts.get(r.productId) : undefined,
    });
  }
  if (views.length === 0) return null;
  return { heading: sectionPayload.heading, subtitle: sectionPayload.subtitle, instagramProfileUrl: sectionPayload.instagramProfileUrl, reels: views };
}
