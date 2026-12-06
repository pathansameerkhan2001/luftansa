import type { Metadata } from "next";
import type { ReactNode } from "react";
import { SiteHeader } from "@/components/header/SiteHeader";
import { HeroSection, renderHeroPayload, renderHeroSlides } from "@/components/hero/HeroSection";
import { requireAdminPage } from "@/lib/auth/require-admin";
import { HERO_SETTINGS_MODULE, HERO_SLIDES_MODULE, resolveHeroSettings } from "@/lib/cms/modules/hero-slides";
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
 *   ?slide=<id>        that slide alone, as last saved (active or not)
 *   ?version=draft     every slide marked active, with its latest saved draft and the saved settings
 *   ?version=live      exactly what the homepage shows now
 * Never cached and never indexed.
 */
export default async function HeroSlidesPreviewPage({ searchParams }: { searchParams: Promise<{ version?: string; slide?: string }> }) {
  await requireAdminPage();
  const params = await searchParams;
  const data = getDataServices();
  let body: ReactNode;

  if (!data) {
    body = <Notice>The database is not available, so the preview cannot be shown.</Notice>;
  } else if (params.slide) {
    const entry = await getEntry(data.repo, HERO_SLIDES_MODULE, params.slide).catch(() => null);
    body = entry ? ((await renderHeroPayload(entry.draft, { desktop: true, mobile: true })) ?? <Notice>This slide is incomplete.</Notice>) : <Notice>Slide not found.</Notice>;
  } else {
    const [entries, settingsEntry] = await Promise.all([listEntries(data.repo, HERO_SLIDES_MODULE), getEntry(data.repo, HERO_SETTINGS_MODULE, "main").catch(() => null)]);
    if (params.version === "live") {
      const live = selectPublished(entries, new Date());
      const settings = resolveHeroSettings(settingsEntry?.status === "PUBLISHED" && settingsEntry.published ? [{ payload: settingsEntry.published }] : []);
      body = (await renderHeroSlides(live, settings)) ?? (
        <>
          <Notice>No slide is active: the homepage shows the single Hero Section (below).</Notice>
          <HeroSection />
        </>
      );
    } else {
      const active = entries.filter((e) => e.status === "PUBLISHED").sort((a, b) => a.displayOrder - b.displayOrder || a.id.localeCompare(b.id));
      const settings = resolveHeroSettings(settingsEntry ? [{ payload: settingsEntry.draft }] : []);
      body = (await renderHeroSlides(active.map((e) => ({ id: e.id, payload: e.draft })), settings)) ?? <Notice>No slide is marked active yet.</Notice>;
    }
  }

  return (
    <div className="min-h-dvh bg-brand-ivory" data-preview="hero-slides">
      <SiteHeader />
      <main>{body}</main>
    </div>
  );
}
