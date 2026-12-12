import "server-only";

/**
 * Hero heights for the admin previews (server): the same rules as the
 * homepage (src/components/hero/HeroSection.tsx), read straight from the
 * database (never cached), for either version:
 *   live   the published heights, or the defaults (exactly what the homepage uses);
 *   draft  the saved draft heights, else the published ones, else the defaults;
 *          `unsaved` (valid heights from the admin form) win over both.
 */
import { HERO_HEIGHT_DEFAULT, HERO_HEIGHT_MODULE, heroHeightSchema, type HeroHeight } from "./modules/hero-height";
import type { ContentEntry } from "./schemas";
import { getEntry } from "./service";
import type { Repository } from "@/lib/db/repository";

export async function loadHeightEntry(repo: Repository): Promise<ContentEntry | null> {
  return getEntry(repo, HERO_HEIGHT_MODULE, "main").catch(() => null);
}

export function previewHeroHeight(entry: ContentEntry | null, version: "draft" | "live", unsaved?: unknown): HeroHeight {
  const live = entry?.status === "PUBLISHED" ? heroHeightSchema.safeParse(entry.published) : null;
  const liveHeights = live?.success ? live.data : { ...HERO_HEIGHT_DEFAULT };
  if (version === "live") return liveHeights;
  const form = heroHeightSchema.safeParse(unsaved);
  if (form.success) return form.data;
  const draft = heroHeightSchema.safeParse(entry?.draft);
  return draft.success ? draft.data : liveHeights;
}
