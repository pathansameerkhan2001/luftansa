"use client";

/**
 * Admin → Hero: the single Hero Section and the global hero heights.
 *
 * Sections: Hero images · Hero height · Image position · Text and button ·
 * Visibility · Preview. One publish bar for the page:
 *   Save draft  saves the hero and the heights as drafts (the website is unchanged);
 *   Preview     every change shows in the preview straight away (before saving);
 *   Publish     asks for confirmation, then publishes what changed; the homepage
 *               cache is refreshed by the CMS API on every publish.
 * Two CMS records are edited here: "hero" (content) and "hero-height" (the
 * heights, also used by Hero Slides). Validation uses the server's schemas.
 */
import { AlertTriangle } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useMediaLibrary } from "@/components/admin/cms/MediaPicker";
import { HERO_PREVIEW_DEVICES, PreviewFrame } from "@/components/admin/cms/PreviewFrame";
import { PublishBar, VisibilityControls } from "@/components/admin/cms/PublishBar";
import { cmsApi, useCmsSingleton, useUnsavedChangesWarning, type CmsEntry } from "@/components/admin/cms/useCmsEntry";
import { FeedbackBanner, PageIntro, Spinner, StatusBadge, useFeedback } from "@/components/admin/cms/ui";
import { HERO_MODULE } from "@/lib/cms/modules/hero";
import { HERO_HEIGHT_DEFAULT, HERO_HEIGHT_MODULE, heroHeightSchema, sameHeroHeight, type HeroHeight } from "@/lib/cms/modules/hero-height";
import { HERO_SLIDES_MODULE, heroSlidesOverridingHero } from "@/lib/cms/modules/hero-slides";
import type { ContentEntry } from "@/lib/cms/schemas";
import { encodePreviewForm } from "@/lib/cms/preview-form";
import { EMPTY, fromDraft, toDraft, validate, type Errors, type HeroForm } from "./hero-form";
import { HeroHeightSection, HeroImagesSection, ImagePositionSection, TextButtonSection } from "./HeroFormSections";

// Shared with Admin → Hero Slides (kept here for existing imports).
export { AltField } from "./HeroFormSections";
export { EMPTY, fromDraft, toDraft, validate, type Errors, type HeroForm } from "./hero-form";

/** `value`, once it has stopped changing for `ms` (so the preview does not reload on every keystroke). */
export function useDebounced<T>(value: T, ms = 450): T {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const id = window.setTimeout(() => setSettled(value), ms);
    return () => window.clearTimeout(id);
  }, [value, ms]);
  return settled;
}

/** Saved heights from a hero-height entry: the draft (what the admin last saved), else the defaults. */
export function savedHeights(entry: CmsEntry | null): HeroHeight {
  const parsed = heroHeightSchema.safeParse(entry?.draft);
  return parsed.success ? parsed.data : { ...HERO_HEIGHT_DEFAULT };
}

/** Heights the homepage uses now: published, else the defaults. */
export function liveHeights(entry: CmsEntry | null): HeroHeight {
  const parsed = entry?.status === "PUBLISHED" ? heroHeightSchema.safeParse(entry.published) : null;
  return parsed?.success ? parsed.data : { ...HERO_HEIGHT_DEFAULT };
}

/** The heights record has saved changes the website does not show yet. */
const heightsPending = (entry: CmsEntry | null) => Boolean(entry && (entry.status !== "PUBLISHED" || entry.hasUnpublishedChanges));

/** Number of Hero Slides the homepage shows instead of the Hero Section (same rule as the homepage). */
function useOverridingSlides() {
  const [count, setCount] = useState(0);
  useEffect(() => {
    cmsApi.list(HERO_SLIDES_MODULE.id).then(
      (items) => setCount(heroSlidesOverridingHero(items as unknown as ContentEntry[], new Date()).length),
      () => setCount(0),
    );
  }, []);
  return count;
}

export function HeroEditor() {
  const cms = useCmsSingleton(HERO_MODULE.id);
  const heightCms = useCmsSingleton(HERO_HEIGHT_MODULE.id);
  const library = useMediaLibrary();
  const overriding = useOverridingSlides();
  const { feedback, setFeedback, clear } = useFeedback();

  const saved = useMemo(() => (cms.entry ? fromDraft(cms.entry.draft) : EMPTY), [cms.entry]);
  const savedHeight = useMemo(() => savedHeights(heightCms.entry), [heightCms.entry]);
  const [edited, setEdited] = useState<{ base: HeroForm; form: HeroForm } | null>(null);
  const [editedHeight, setEditedHeight] = useState<{ base: HeroHeight; value: HeroHeight } | null>(null);
  const [showErrors, setShowErrors] = useState(false);

  // Edits are kept against the saved version they started from; a new saved
  // version (after save/publish/reload) resets the form to it.
  const form = edited && edited.base === saved ? edited.form : saved;
  const heights = editedHeight && editedHeight.base === savedHeight ? editedHeight.value : savedHeight;
  const set = (patch: Partial<HeroForm>) => setEdited({ base: saved, form: { ...form, ...patch } });
  const setHeights = (value: HeroHeight) => setEditedHeight({ base: savedHeight, value });
  const heroDirty = JSON.stringify(form) !== JSON.stringify(saved);
  const heightDirty = !sameHeroHeight(heights, savedHeight);
  const dirty = heroDirty || heightDirty;
  useUnsavedChangesWarning(dirty);

  const check = validate(form);
  const errors: Errors = showErrors && !check.ok ? check.errors : {};
  const heightPending = heightDirty || heightsPending(heightCms.entry);

  // Live preview of unsaved changes: the hero form (when complete) and the heights.
  const previewForm = useDebounced(dirty ? encodePreviewForm({ ...(heroDirty && check.ok ? { hero: toDraft(form) } : {}), ...(heightDirty ? { height: heights } : {}) }) : "");
  const previewUnsaved = previewForm !== "";

  const state = cms.entry ? cms.entry.status : null;
  const attempt = async (action: "save" | "publish") => {
    clear();
    if (heroDirty && !check.ok) {
      setShowErrors(true);
      setFeedback({ tone: "error", message: "Please fix the highlighted fields." });
      return;
    }
    try {
      if (action === "save") {
        if (heroDirty && check.ok) await cms.saveDraft(check.payload);
        if (heightDirty) await heightCms.saveDraft(heights as unknown as Record<string, unknown>);
        setFeedback({ tone: "success", message: "Draft saved. The website is unchanged until you publish." });
      } else {
        // Publish what changed. A deactivated hero is only published again when that is what was asked for (not for a height change).
        const publishHero = heroDirty || state === "DRAFT" || (cms.entry?.status === "PUBLISHED" && cms.entry.hasUnpublishedChanges) || (state === "UNPUBLISHED" && !heightPending);
        if (publishHero) {
          if (!check.ok) {
            setShowErrors(true);
            setFeedback({ tone: "error", message: "Please fix the highlighted fields before publishing." });
            return;
          }
          await cms.publish(heroDirty || !cms.entry ? check.payload : undefined);
        }
        if (heightPending) await heightCms.publish(heightDirty || !heightCms.entry ? (heights as unknown as Record<string, unknown>) : undefined);
        setFeedback({
          tone: "success",
          message: `Published. ${overriding > 0 ? "The homepage shows the active Hero Slides" + (heightPending ? " at the new heights" : "") + "." : "The new hero is live on the website."} Visitors see it within a few seconds.`,
        });
      }
      setShowErrors(false);
      setEdited(null);
      setEditedHeight(null);
    } catch (e) {
      setFeedback({ tone: "error", message: (e as Error).message });
    }
  };

  if ((cms.loading && !cms.entry) || (heightCms.loading && !heightCms.entry)) {
    return (
      <div className="space-y-6">
        <PageIntro eyebrow="Website" title="Hero Section" />
        <Spinner label="Loading the hero…" />
      </div>
    );
  }
  const loadError = cms.loadError ?? heightCms.loadError;
  if (loadError) {
    return (
      <div className="space-y-6">
        <PageIntro eyebrow="Website" title="Hero Section" />
        <FeedbackBanner
          feedback={{ tone: "error", message: loadError }}
          onDismiss={() => {
            void cms.reload();
            void heightCms.reload();
          }}
        />
      </div>
    );
  }

  const live = liveHeights(heightCms.entry);
  const confirmPublish = (
    <div className="space-y-2 text-[13.5px]">
      <p>The homepage will update within a few seconds. This will publish:</p>
      <ul className="list-disc space-y-1 pl-5">
        {heroDirty || state !== "PUBLISHED" || cms.entry?.hasUnpublishedChanges ? <li>the hero images, position, text and button</li> : null}
        {heightPending ? (
          <li>
            the hero height: Desktop {heights.desktop}px, Tablet {heights.tablet}px, Mobile {heights.mobile}px (also used by Hero Slides without their own heights)
          </li>
        ) : null}
      </ul>
      {overriding > 0 ? <p className="text-amber-900">Active Hero Slides are shown on the homepage instead of this Hero Section.</p> : null}
    </div>
  );

  return (
    <div className="space-y-6" data-hero-editor>
      <PageIntro
        eyebrow="Website"
        title="Hero Section"
        description="The full-width banner at the top of the homepage. Choose the images, set how tall the hero is on desktops, tablets and phones, pick the important part of each image, add optional text, preview, then publish."
      />

      {overriding > 0 ? (
        <p role="alert" className="flex items-start gap-2.5 rounded-2xl border border-amber-400 bg-amber-50 px-4 py-3 text-[13.5px] leading-snug text-amber-950" data-hero-overridden>
          <AlertTriangle aria-hidden="true" className="mt-0.5 size-4.5 shrink-0" />
          <span>
            <b className="font-semibold">{overriding === 1 ? "1 Hero Slide is active" : `${overriding} Hero Slides are active`}</b>, so the homepage shows {overriding === 1 ? "that slide" : "those slides"} instead of this Hero Section. The Hero height below still applies to them.
            To show this Hero Section, deactivate the slides in Admin → Hero Slides.
          </span>
        </p>
      ) : null}

      <PublishBar
        entry={cms.entry}
        dirty={dirty}
        busy={cms.busy ?? heightCms.busy}
        sectionLabel="Hero Section"
        extraPending={heightPending}
        extraStatus={heightsPending(heightCms.entry) && !heightDirty ? <StatusBadge tone="warning">Height: saved, not live</StatusBadge> : null}
        confirmPublish={confirmPublish}
        onSave={() => void attempt("save")}
        onPublish={() => void attempt("publish")}
        onUnpublish={() =>
          cms.unpublish().then(
            () => setFeedback({ tone: "success", message: "The hero is now inactive and hidden on the website." }),
            (e: Error) => setFeedback({ tone: "error", message: e.message }),
          )
        }
        onDiscard={() => {
          setEdited(null);
          setEditedHeight(null);
          setShowErrors(false);
          clear();
        }}
      />

      <FeedbackBanner feedback={feedback} onDismiss={clear} />
      {library.error ? <FeedbackBanner feedback={{ tone: "error", message: `Media Library: ${library.error}` }} onDismiss={() => void library.reload()} /> : null}

      <HeroImagesSection idPrefix="hero" form={form} errors={errors} library={library} set={set} />
      <HeroHeightSection value={heights} onChange={setHeights} slidesActive={overriding > 0} />
      <ImagePositionSection idPrefix="hero" form={form} library={library} heights={heights} set={set} />
      <TextButtonSection idPrefix="hero" form={form} errors={errors} set={set} />

      <section className="rounded-2xl border border-[#e3d6bd] bg-white p-4 sm:p-6" aria-labelledby="visibility-heading">
        <h2 id="visibility-heading" className="font-serif text-[21px] font-semibold text-brand-black">
          Visibility
        </h2>
        <p className="mt-0.5 text-[13px] text-brand-text/65">Applies straight away to the published hero.</p>
        <div className="mt-4">
          <VisibilityControls
            value={cms.entry?.visibility ?? { desktop: true, mobile: true }}
            disabled={!cms.entry}
            busy={cms.busy === "visibility"}
            onChange={(v) =>
              void cms.setVisibility(v).then(
                () => setFeedback({ tone: "success", message: "Visibility updated on the website." }),
                (e: Error) => setFeedback({ tone: "error", message: e.message }),
              )
            }
          />
        </div>
      </section>

      <section className="rounded-2xl border border-[#e3d6bd] bg-white p-4 sm:p-6" aria-labelledby="preview-heading">
        <h2 id="preview-heading" className="font-serif text-[21px] font-semibold text-brand-black">
          Preview
        </h2>
        <div className="mt-4">
          <PreviewFrame
            devices={HERO_PREVIEW_DEVICES}
            title="Hero Section"
            draftLabel={previewUnsaved ? "Draft · unsaved changes" : "Saved draft"}
            draftSrc={`/admin/preview/hero?version=draft${previewForm ? `&form=${previewForm}` : ""}`}
            liveSrc="/admin/preview/hero?version=live"
            reloadKey={`${cms.entry?.version ?? "none"}.${heightCms.entry?.version ?? "none"}`}
            note={
              previewUnsaved
                ? `Showing your changes before they are saved${heroDirty && !check.ok ? " (the hero itself is incomplete, so its saved version is shown)" : ""}. Nothing is on the website until you publish.`
                : `Uses the same layout as the homepage at each device's real width. Live heights now: Desktop ${live.desktop}px, Tablet ${live.tablet}px, Mobile ${live.mobile}px.`
            }
          />
        </div>
      </section>
    </div>
  );
}
