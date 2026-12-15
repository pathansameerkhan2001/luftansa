import type { Metadata } from "next";
import type { ReactNode } from "react";
import { PreviewBadge } from "@/components/admin/cms/PreviewBadge";
import { SiteHeader } from "@/components/header/SiteHeader";
import { HeroSection, renderHeroPayload, renderHeroSlides } from "@/components/hero/HeroSection";
import { requireAdminPage } from "@/lib/auth/require-admin";
import { loadHeightEntry, previewHeroHeight } from "@/lib/cms/hero-preview";
import { HERO_SETTINGS_MODULE, HERO_SLIDES_MODULE, heroSlidePayloadSchema, resolveHeroSettings, slideHeroHeight } from "@/lib/cms/modules/hero-slides";
import { decodePreviewForm } from "@/lib/cms/preview-form";
import { selectPublished } from "@/lib/cms/published";
import { getEntry, listEntries } from "@/lib/cms/service";
import { getDataServices } from "@/lib/db/client";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Hero Slides preview", robots: { index: false, follow: false } };

function Notice({ children }: { children: ReactNode }) {
  return (
    <p role="note" className="mx-auto my-6 max-w-xl rounded-xl border border-dashed border-[#d9c79f] bg-[#fffdf8] px-4 py-3 text-center text-[13.5px] text-brand-text/75">
      {children}
    </p>
  );
}

/**
 * Admin-only Hero Slides preview (inside the admin PreviewFrame, or a new tab
 * from a slide's editor), with the real storefront header and hero components:
 *   ?slide=<id>          that slide alone, as last saved (active or not)
 *   ?slide=<id>&form=…   that slide with the admin's unsaved changes (validated)
 *   ?form=…              a new, not yet saved slide
 *   ?version=draft       every slide marked active, with its latest saved draft, settings and heights
 *   ?version=live        exactly what the homepage shows now
 * A slide is shown at its own heights, or the global hero heights (draft
 * heights in draft views, published heights live). Never cached and never indexed.
 */
export default async function HeroSlidesPreviewPage({ searchParams }: { searchParams: Promise<{ version?: string; slide?: string; form?: string }> }) {
  await requireAdminPage();
  const params = await searchParams;
  const version = params.version === "live" ? "live" : "draft";
  const form = version === "draft" ? decodePreviewForm(params.form) : null;
  const formSlide = form ? heroSlidePayloadSchema.safeParse(form.slide) : null;
  const unsavedSlide = formSlide?.success ? formSlide.data : undefined;
  const data = getDataServices();
  let body: ReactNode;

  if (!data) {
    body = <Notice>The database is not available, so the preview cannot be shown.</Notice>;
  } else if (params.slide || form) {
    const [entry, heightEntry] = await Promise.all([params.slide ? getEntry(data.repo, HERO_SLIDES_MODULE, params.slide).catch(() => null) : null, loadHeightEntry(data.repo)]);
    const payload = unsavedSlide ?? entry?.draft;
    const parsed = heroSlidePayloadSchema.safeParse(payload);
    const heights = slideHeroHeight(parsed.success ? parsed.data : {}, previewHeroHeight(heightEntry, "draft"));
    body = payload ? ((await renderHeroPayload(payload, { desktop: true, mobile: true }, heights)) ?? <Notice>This slide is incomplete: check the highlighted fields (for example the alt text of an image).</Notice>) : <Notice>{params.slide ? "Slide not found." : "Fill in this slide to see it."}</Notice>;
  } else {
    const [entries, settingsEntry, heightEntry] = await Promise.all([listEntries(data.repo, HERO_SLIDES_MODULE), getEntry(data.repo, HERO_SETTINGS_MODULE, "main").catch(() => null), loadHeightEntry(data.repo)]);
    const heights = previewHeroHeight(heightEntry, version);
    if (version === "live") {
      const live = selectPublished(entries, new Date());
      const settings = resolveHeroSettings(settingsEntry?.status === "PUBLISHED" && settingsEntry.published ? [{ payload: settingsEntry.published }] : []);
      body = (await renderHeroSlides(live, settings, heights)) ?? (
        <>
          <Notice>No slide is active: the homepage shows the single Hero Section (below).</Notice>
          <HeroSection />
        </>
      );
    } else {
      const active = entries.filter((e) => e.status === "PUBLISHED").sort((a, b) => a.displayOrder - b.displayOrder || a.id.localeCompare(b.id));
      const settings = resolveHeroSettings(settingsEntry ? [{ payload: settingsEntry.draft }] : []);
      body = (await renderHeroSlides(active.map((e) => ({ id: e.id, payload: e.draft })), settings, heights)) ?? <Notice>No slide is marked active yet.</Notice>;
    }
  }

  return (
    <div className="min-h-dvh bg-brand-ivory" data-preview="hero-slides">
      <SiteHeader />
      <main>{body}</main>
      <PreviewBadge version={version} unsaved={Boolean(unsavedSlide)} />
    </div>
  );
}
