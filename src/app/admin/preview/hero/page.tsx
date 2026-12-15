import type { Metadata } from "next";
import type { ReactNode } from "react";
import { PreviewBadge } from "@/components/admin/cms/PreviewBadge";
import { SiteHeader } from "@/components/header/SiteHeader";
import { FallbackHero, HeroSection, renderHeroPayload } from "@/components/hero/HeroSection";
import { requireAdminPage } from "@/lib/auth/require-admin";
import { loadHeightEntry, previewHeroHeight } from "@/lib/cms/hero-preview";
import { HERO_MODULE, heroPayloadSchema } from "@/lib/cms/modules/hero";
import { HERO_SLIDES_MODULE, heroSlidesOverridingHero } from "@/lib/cms/modules/hero-slides";
import { decodePreviewForm } from "@/lib/cms/preview-form";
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
 * Uses the real storefront header and hero components (HeroSection.tsx), so
 * height, image, crop, focal point, text, button and video behave exactly as
 * on the homepage at the frame's width:
 *   ?version=draft          the saved draft (hero and hero height)
 *   ?version=draft&form=…   the admin's unsaved changes (preview-form.ts), validated
 *   ?version=live           exactly what the website shows now
 * Never cached and never indexed; outside the admin shell so it looks like the storefront.
 *
 * Active Hero Slides take precedence over this Hero Section on the homepage
 * (HeroSection.tsx). When any are live, the preview says so first, and the
 * live view renders the real homepage hero (the slides), so it never shows a
 * hero the website is not showing.
 */
export default async function HeroPreviewPage({ searchParams }: { searchParams: Promise<{ version?: string; form?: string }> }) {
  await requireAdminPage();
  const params = await searchParams;
  const version = params.version === "live" ? "live" : "draft";
  const form = version === "draft" ? decodePreviewForm(params.form) : null;
  const formHero = form ? heroPayloadSchema.safeParse(form.hero) : null;
  const unsavedHero = formHero?.success ? formHero.data : undefined;
  const data = getDataServices();
  const [entry, slideEntries, heightEntry] = data
    ? await Promise.all([getEntry(data.repo, HERO_MODULE, "main").catch(() => null), listEntries(data.repo, HERO_SLIDES_MODULE).catch(() => []), loadHeightEntry(data.repo)])
    : [null, [], null];
  const heights = previewHeroHeight(heightEntry, version, form?.height);
  const overridingSlides = heroSlidesOverridingHero(slideEntries, new Date());
  const overridden = overridingSlides.length > 0;
  const visibility = entry?.visibility ?? { desktop: true, mobile: true };

  let body: ReactNode;
  if (overridden && version === "live") {
    // Exactly what the homepage renders now: the Hero Slides, not this Hero Section.
    body = <HeroSection />;
  } else if (version === "draft" && (unsavedHero || entry)) {
    body = (
      <>
        {(await renderHeroPayload(unsavedHero ?? entry?.draft, visibility, heights)) ?? <Notice>This hero is incomplete: check the highlighted fields (for example the alt text of an image).</Notice>}
        {!visibility.mobile ? <Notice className="sm:hidden">Hidden on phones (visibility setting).</Notice> : null}
        {!visibility.desktop ? <Notice className="hidden sm:block">Hidden on tablets and desktops (visibility setting).</Notice> : null}
      </>
    );
  } else if (version === "live" && entry?.status === "PUBLISHED" && entry.published) {
    body = await renderHeroPayload(entry.published, entry.visibility, heights);
  } else if (version === "live" && entry?.publishedAt) {
    body = <Notice>The hero is inactive: the website currently shows no hero.</Notice>;
  } else {
    body = (
      <>
        <FallbackHero heights={heights} />
        <Notice>{entry ? "Not published yet. The website shows this default hero." : "Nothing has been saved yet. This is the default hero the website shows today."}</Notice>
      </>
    );
  }

  return (
    <div className="min-h-dvh bg-brand-ivory" data-preview={`hero-${version}`} data-preview-heights={`${heights.desktop},${heights.tablet},${heights.mobile}`}>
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
      <PreviewBadge version={version} unsaved={Boolean(unsavedHero || (form && form.height !== undefined))} />
    </div>
  );
}
