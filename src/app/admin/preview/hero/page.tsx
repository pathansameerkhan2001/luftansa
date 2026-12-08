import type { Metadata } from "next";
import type { ReactNode } from "react";
import { SiteHeader } from "@/components/header/SiteHeader";
import { FallbackHero, HeroSection, renderHeroPayload } from "@/components/hero/HeroSection";
import { requireAdminPage } from "@/lib/auth/require-admin";
import { HERO_MODULE } from "@/lib/cms/modules/hero";
import { HERO_SLIDES_MODULE, heroSlidesOverridingHero } from "@/lib/cms/modules/hero-slides";
import { getEntry, listEntries } from "@/lib/cms/service";
import { getDataServices } from "@/lib/db/client";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Hero preview", robots: { index: false, follow: false } };

function Notice({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <p role="note" className={`mx-auto my-6 max-w-xl rounded-xl border border-dashed border-[#d9c79f] bg-[#fffdf8] px-4 py-3 text-center text-[13.5px] text-brand-text/75 ${className}`}>
      {children}
    </p>
  );
}

/**
 * Admin-only hero preview (rendered inside the admin PreviewFrame iframe).
 * Uses the real storefront header and hero components with the saved draft
 * (?version=draft) or exactly what the website shows now (?version=live).
 * Never cached and never indexed; outside the admin shell so it looks like the storefront.
 *
 * Active Hero Slides take precedence over this Hero Section on the homepage
 * (HeroSection.tsx). When any are live, the preview says so first, and the
 * live view renders the real homepage hero (the slides), so it never shows a
 * hero the website is not showing.
 */
export default async function HeroPreviewPage({ searchParams }: { searchParams: Promise<{ version?: string }> }) {
  await requireAdminPage();
  const version = (await searchParams).version === "live" ? "live" : "draft";
  const data = getDataServices();
  const [entry, slideEntries] = data
    ? await Promise.all([getEntry(data.repo, HERO_MODULE, "main").catch(() => null), listEntries(data.repo, HERO_SLIDES_MODULE).catch(() => [])])
    : [null, []];
  const overridingSlides = heroSlidesOverridingHero(slideEntries, new Date());
  const overridden = overridingSlides.length > 0;

  let body: ReactNode;
  if (overridden && version === "live") {
    // Exactly what the homepage renders now: the Hero Slides, not this Hero Section.
    body = <HeroSection />;
  } else if (!entry) {
    body = (
      <>
        <FallbackHero />
        <Notice>Nothing has been saved yet. This is the default hero the website shows today.</Notice>
      </>
    );
  } else if (version === "draft") {
    body = (
      <>
        {(await renderHeroPayload(entry.draft, entry.visibility)) ?? null}
        {!entry.visibility.mobile ? <Notice className="sm:hidden">Hidden on phones (visibility setting).</Notice> : null}
        {!entry.visibility.desktop ? <Notice className="hidden sm:block">Hidden on tablets and desktops (visibility setting).</Notice> : null}
      </>
    );
  } else if (entry.status === "PUBLISHED" && entry.published) {
    body = await renderHeroPayload(entry.published, entry.visibility);
  } else if (entry.publishedAt) {
    body = <Notice>The hero is inactive: the website currently shows no hero.</Notice>;
  } else {
    body = (
      <>
        <FallbackHero />
        <Notice>Not published yet. The website shows this default hero.</Notice>
      </>
    );
  }

  return (
    <div className="min-h-dvh bg-brand-ivory" data-preview={`hero-${version}`}>
      <SiteHeader />
      <main>
        {overridden ? (
          <p role="alert" data-hero-overridden className="mx-auto my-4 max-w-xl rounded-xl border border-amber-400 bg-amber-50 px-4 py-3 text-center text-[13.5px] text-amber-900">
            {overridingSlides.length === 1 ? "1 Hero Slide is" : `${overridingSlides.length} Hero Slides are`} active, so the homepage shows{" "}
            {overridingSlides.length === 1 ? "that slide" : "those slides"} instead of this Hero Section{version === "live" ? " (shown below)" : ""}. To show this hero, deactivate them in Admin → Hero Slides.
          </p>
        ) : null}
        {body}
      </main>
    </div>
  );
}
