"use client";

/**
 * Admin → Hero Slides: several homepage hero slides, on the existing CMS
 * ("hero-slides" list module, "hero-settings" singleton) and Media Library.
 *
 *   - Slides: add, edit, reorder, activate/deactivate, delete, preview.
 *     Active = published; inactive = kept but not shown. Saving an active
 *     slide puts it live straight away (as with Instagram Reels).
 *   - Each slide has the Hero Section's fields (shared form and validation):
 *     desktop image (required) and optional video, optional mobile image and
 *     video, focal points, heading, description and button.
 *   - Settings: autoplay, seconds per slide and transition (published on save).
 *
 * Uploads use the Media Library (server-checked type, contents and size);
 * nothing here talks to storage directly.
 */
import Image from "next/image";
import { ArrowDown, ArrowUp, Eye, EyeOff, GalleryHorizontal, Images, Monitor, Pencil, Plus, Settings2, Smartphone, Trash2, Type, Video } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Card, TextField } from "@/components/admin/cms/FormFields";
import { FocalPointPicker, MediaField, useMediaLibrary, type MediaLibraryState } from "@/components/admin/cms/MediaPicker";
import { HERO_PREVIEW_DEVICES, PreviewFrame } from "@/components/admin/cms/PreviewFrame";
import { cmsApi, useCmsSingleton, useUnsavedChangesWarning, type CmsEntry } from "@/components/admin/cms/useCmsEntry";
import { adminFetch, BTN_ICON, BTN_PRIMARY, BTN_SECONDARY, ConfirmDialog, EmptyState, FeedbackBanner, INPUT, PageIntro, Spinner, StatusBadge, useFeedback } from "@/components/admin/cms/ui";
import { formatBytes } from "@/lib/media/client-upload";
import { HERO_INTERVAL_RANGE, HERO_SETTINGS_DEFAULT, HERO_SETTINGS_MODULE, HERO_SLIDES_MODULE, heroSettingsPayloadSchema, MAX_HERO_SLIDES, type HeroSettings, type HeroSlidePayload } from "@/lib/cms/modules/hero-slides";
import { AltField, EMPTY, fromDraft, validate, type Errors, type HeroForm } from "./HeroEditor";

/** Preview URL for a Media Library key (the library's URL when known, else the /media route). */
const mediaUrl = (library: MediaLibraryState, key: string) => library.byKey.get(key)?.url ?? `/media/${key.split("/").map(encodeURIComponent).join("/")}`;
const sortEntries = (list: readonly CmsEntry[]) => [...list].sort((a, b) => a.displayOrder - b.displayOrder || a.id.localeCompare(b.id));
const slideTitle = (d: Partial<HeroSlidePayload>) => d.heading || d.desktop?.image?.alt || "Image-only slide";

/* ---------------------------------------------------------------- editor --- */

function SlideEditor({ entry, library, onClose, onSaved }: { entry: CmsEntry | null; library: MediaLibraryState; onClose: () => void; onSaved: (entry: CmsEntry, message: string) => void }) {
  const initial = useMemo(() => ({ form: entry ? fromDraft(entry.draft) : EMPTY, active: entry ? entry.status === "PUBLISHED" : true }), [entry]);
  const [form, setForm] = useState<HeroForm>(initial.form);
  const [active, setActive] = useState(initial.active);
  const [showErrors, setShowErrors] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = (patch: Partial<HeroForm>) => setForm((f) => ({ ...f, ...patch }));
  const dirty = JSON.stringify(form) !== JSON.stringify(initial.form) || active !== initial.active;
  useUnsavedChangesWarning(dirty);

  const check = validate(form);
  const errors: Errors = showErrors && !check.ok ? check.errors : {};
  const videoLimit = library.limits ? formatBytes(library.limits.videoBytes) : "4 MB";
  const desktopAsset = form.desktopImageKey ? library.byKey.get(form.desktopImageKey) : undefined;
  const mobileAsset = form.mobileImageKey ? library.byKey.get(form.mobileImageKey) : undefined;
  const mobileFocalSrc = (mobileAsset ?? desktopAsset)?.url;

  const save = async () => {
    setError(null);
    if (!check.ok) {
      setShowErrors(true);
      setError("Please fix the highlighted fields.");
      return;
    }
    setBusy(true);
    try {
      const draft = check.payload as unknown as Record<string, unknown>;
      let current = entry ? await cmsApi.patch(HERO_SLIDES_MODULE.id, entry.id, { action: "saveDraft", version: entry.version, draft }) : await cmsApi.create(HERO_SLIDES_MODULE.id, draft);
      if (active) current = await cmsApi.patch(HERO_SLIDES_MODULE.id, current.id, { action: "publish", version: current.version });
      else if (current.status === "PUBLISHED") current = await cmsApi.patch(HERO_SLIDES_MODULE.id, current.id, { action: "unpublish", version: current.version });
      onSaved(current, active ? (entry ? "Slide saved and shown on the homepage." : "Slide added and shown on the homepage.") : "Slide saved as inactive (not shown on the homepage).");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="space-y-5 rounded-2xl border border-brand-gold/40 bg-[#fffdf8] p-4 shadow-[0_10px_30px_-18px_rgba(60,45,20,0.35)] sm:p-6" aria-labelledby="slide-editor-title" data-slide-editor>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="slide-editor-title" className="font-serif text-[22px] font-semibold text-brand-black">
          {entry ? "Edit slide" : "Add a slide"}
        </h2>
        <label className="flex items-center gap-2.5 text-[13.5px] font-semibold">
          <input type="checkbox" className="size-4 accent-[#161513]" checked={active} onChange={(e) => setActive(e.target.checked)} data-field="active" />
          Active (shown on the homepage)
        </label>
      </div>
      {error ? <FeedbackBanner feedback={{ tone: "error", message: error }} onDismiss={() => setError(null)} /> : null}

      <Card icon={<Monitor className="size-4.5" strokeWidth={1.5} />} title="Desktop" description="Tablets and desktops (screens 640px and wider).">
        <MediaField
          id="slide-desktop-image"
          label="Desktop image"
          kind="image"
          required
          folder="hero"
          library={library}
          value={form.desktopImageKey}
          error={errors.desktopImage}
          help="A wide landscape photo (for example 2400×1350). Also the poster shown while a video loads, and on phones when no mobile image is set."
          onChange={(key, asset) => set({ desktopImageKey: key, ...(key && !form.desktopAlt && asset?.alt ? { desktopAlt: asset.alt } : {}), ...(key ? {} : { desktopAlt: "" }) })}
        >
          <AltField id="slide-desktop-alt" value={form.desktopAlt} error={errors.desktopAlt} onChange={(desktopAlt) => set({ desktopAlt })} />
          {desktopAsset ? <FocalPointPicker id="slide-desktop-focal" src={desktopAsset.url} label="Desktop focal point" value={form.desktopFocal} onChange={(desktopFocal) => set({ desktopFocal })} /> : null}
        </MediaField>
        <MediaField
          id="slide-desktop-video"
          label="Desktop video (optional)"
          kind="video"
          folder="hero"
          library={library}
          value={form.desktopVideoKey}
          error={errors.desktopVideo}
          help={`Muted and looping over the image while the slide is shown. Not played for visitors who prefer reduced motion. MP4 or WebM up to ${videoLimit}.`}
          onChange={(desktopVideoKey) => set({ desktopVideoKey })}
        />
      </Card>

      <Card icon={<Smartphone className="size-4.5" strokeWidth={1.5} />} title="Mobile" description="Phones (screens narrower than 640px).">
        <MediaField
          id="slide-mobile-image"
          label="Mobile image (optional)"
          kind="image"
          folder="hero"
          library={library}
          value={form.mobileImageKey}
          error={errors.mobileImage}
          help="A taller crop for phones. If empty, phones show the desktop image, cropped around the mobile focal point."
          onChange={(key, asset) => set({ mobileImageKey: key, ...(key && !form.mobileAlt && asset?.alt ? { mobileAlt: asset.alt } : {}), ...(key ? {} : { mobileAlt: "" }) })}
        >
          <AltField id="slide-mobile-alt" value={form.mobileAlt} error={errors.mobileAlt} onChange={(mobileAlt) => set({ mobileAlt })} />
        </MediaField>
        {mobileFocalSrc ? (
          <FocalPointPicker id="slide-mobile-focal" src={mobileFocalSrc} label={mobileAsset ? "Mobile focal point" : "Mobile focal point (on the desktop image)"} value={form.mobileFocal} onChange={(mobileFocal) => set({ mobileFocal })} />
        ) : null}
        <MediaField
          id="slide-mobile-video"
          label="Mobile video (optional)"
          kind="video"
          folder="hero"
          library={library}
          value={form.mobileVideoKey}
          error={errors.mobileVideo}
          help={`Phones never download the desktop video: without a mobile video they show the image only. Keep it short and small. MP4 or WebM up to ${videoLimit}.`}
          onChange={(mobileVideoKey) => set({ mobileVideoKey })}
        />
      </Card>

      <Card icon={<Type className="size-4.5" strokeWidth={1.5} />} title="Text and button" description="All optional. Leave empty for an image-only slide.">
        <TextField id="slide-heading" label="Heading" value={form.heading} max={120} error={errors.heading} onChange={(heading) => set({ heading })} help="The large heading over the image. Use only confirmed wording." />
        <TextField id="slide-description" label="Description" value={form.subtitle} max={240} error={errors.subtitle} multiline onChange={(subtitle) => set({ subtitle })} />
        <div className="grid gap-5 sm:grid-cols-2">
          <TextField id="slide-cta-label" label="Button text" value={form.ctaLabel} max={40} error={errors.ctaLabel} onChange={(ctaLabel) => set({ ctaLabel })} help="Both text and destination, or neither." />
          <TextField
            id="slide-cta-href"
            label="Button destination"
            value={form.ctaHref}
            max={300}
            error={errors.ctaHref}
            onChange={(ctaHref) => set({ ctaHref })}
            help="A page on this site starting with / (for example /perfumes), or a full https:// address (opens in a new tab)."
          />
        </div>
      </Card>

      <div className="flex flex-wrap items-center justify-end gap-2.5 border-t border-[#efe6d4] pt-4">
        {entry ? (
          <a href={`/admin/preview/hero-slides?slide=${encodeURIComponent(entry.id)}`} target="_blank" rel="noopener noreferrer" className={`${BTN_SECONDARY} mr-auto`}>
            Preview this slide<span className="sr-only"> (opens in a new tab; shows the last saved version)</span>
          </a>
        ) : null}
        <button type="button" onClick={onClose} disabled={busy} className={BTN_SECONDARY}>
          Cancel
        </button>
        <button type="button" onClick={() => void save()} disabled={busy} className={BTN_PRIMARY} data-action="save-slide">
          {busy ? <Spinner label="Saving…" /> : entry ? "Save slide" : "Add slide"}
        </button>
      </div>
    </section>
  );
}

/* -------------------------------------------------------------- settings --- */

function SlideSettings({ onChanged }: { onChanged: () => void }) {
  const cms = useCmsSingleton(HERO_SETTINGS_MODULE.id);
  const saved = useMemo<HeroSettings>(() => {
    const parsed = heroSettingsPayloadSchema.safeParse(cms.entry?.published ?? cms.entry?.draft);
    return parsed.success ? parsed.data : HERO_SETTINGS_DEFAULT;
  }, [cms.entry]);
  const [edited, setEdited] = useState<{ base: HeroSettings; value: { autoplay: boolean; intervalSeconds: string; transition: HeroSettings["transition"] } } | null>(null);
  const value = edited && edited.base === saved ? edited.value : { ...saved, intervalSeconds: String(saved.intervalSeconds) };
  const set = (patch: Partial<typeof value>) => setEdited({ base: saved, value: { ...value, ...patch } });
  const { feedback, setFeedback, clear } = useFeedback();
  const parsed = heroSettingsPayloadSchema.safeParse({ ...value, intervalSeconds: Number(value.intervalSeconds) });
  const dirty = JSON.stringify(value) !== JSON.stringify({ ...saved, intervalSeconds: String(saved.intervalSeconds) });

  const save = async () => {
    clear();
    if (!parsed.success) {
      setFeedback({ tone: "error", message: parsed.error.issues[0]?.message ?? "Check the settings." });
      return;
    }
    try {
      await cms.publish(parsed.data as unknown as Record<string, unknown>);
      setEdited(null);
      setFeedback({ tone: "success", message: "Settings saved and live on the homepage." });
      onChanged();
    } catch (e) {
      setFeedback({ tone: "error", message: (e as Error).message });
    }
  };

  return (
    <Card icon={<Settings2 className="size-4.5" strokeWidth={1.5} />} title="Slideshow settings" description="How the homepage moves between slides. Visitors who prefer reduced motion always get still slides they change themselves.">
      <FeedbackBanner feedback={feedback} onDismiss={clear} />
      {cms.loading && !cms.entry ? (
        <Spinner label="Loading settings…" />
      ) : (
        <div className="grid gap-5 sm:grid-cols-3">
          <label className="flex items-center gap-2.5 self-end pb-2 text-[13.5px] font-semibold">
            <input type="checkbox" className="size-4 accent-[#161513]" checked={value.autoplay} onChange={(e) => set({ autoplay: e.target.checked })} data-field="autoplay" />
            Play automatically
          </label>
          <label className="block">
            <span className="text-[13px] font-semibold text-brand-black">Seconds per slide</span>
            <input
              type="number"
              inputMode="numeric"
              min={HERO_INTERVAL_RANGE.min}
              max={HERO_INTERVAL_RANGE.max}
              step={1}
              value={value.intervalSeconds}
              disabled={!value.autoplay}
              onChange={(e) => set({ intervalSeconds: e.target.value })}
              className={`${INPUT} mt-1.5 h-10`}
              aria-describedby="slide-interval-help"
              data-field="interval"
            />
            <span id="slide-interval-help" className="mt-1 block text-[12px] text-brand-text/55">
              {HERO_INTERVAL_RANGE.min}–{HERO_INTERVAL_RANGE.max} seconds. Pauses while a visitor hovers, uses the keyboard or presses Pause.
            </span>
          </label>
          <label className="block">
            <span className="text-[13px] font-semibold text-brand-black">Transition</span>
            <select value={value.transition} onChange={(e) => set({ transition: e.target.value as HeroSettings["transition"] })} className={`${INPUT} mt-1.5 h-10`} data-field="transition">
              <option value="fade">Fade</option>
              <option value="slide">Slide</option>
            </select>
          </label>
        </div>
      )}
      <div className="flex justify-end">
        <button type="button" onClick={() => void save()} disabled={!dirty || cms.busy !== null} className={BTN_PRIMARY} data-action="save-settings">
          {cms.busy ? <Spinner label="Saving…" /> : "Save settings"}
        </button>
      </div>
    </Card>
  );
}

/* ------------------------------------------------------------------ list --- */

export function HeroSlidesManager() {
  const library = useMediaLibrary();
  const { feedback, setFeedback, clear } = useFeedback();
  const [entries, setEntries] = useState<CmsEntry[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [editing, setEditing] = useState<CmsEntry | "new" | null>(null);
  const [deleting, setDeleting] = useState<CmsEntry | null>(null);
  const [busy, setBusy] = useState(false);
  const [previewKey, setPreviewKey] = useState(0);

  const sorted = useMemo(() => sortEntries(entries ?? []), [entries]);
  const reload = useCallback(async () => {
    try {
      setEntries(await cmsApi.list(HERO_SLIDES_MODULE.id));
      setLoadError(null);
    } catch (e) {
      setLoadError((e as Error).message);
    }
  }, []);
  useEffect(() => {
    void reload();
  }, [reload]);

  const changed = (message: string) => {
    setFeedback({ tone: "success", message });
    setPreviewKey((k) => k + 1);
  };

  const move = async (index: number, delta: -1 | 1) => {
    const to = index + delta;
    if (to < 0 || to >= sorted.length) return;
    const next = [...sorted];
    const [m] = next.splice(index, 1);
    next.splice(to, 0, m);
    setBusy(true);
    clear();
    try {
      const r = await adminFetch<{ items: CmsEntry[] }>(`/api/admin/cms/${HERO_SLIDES_MODULE.id}/reorder`, { method: "POST", body: JSON.stringify({ order: next.map((e) => ({ id: e.id, version: e.version })) }) });
      setEntries(r.items);
      changed("Order saved. The homepage shows active slides in this order.");
    } catch (e) {
      setFeedback({ tone: "error", message: (e as Error).message });
      await reload();
    } finally {
      setBusy(false);
    }
  };

  const toggleActive = async (entry: CmsEntry) => {
    setBusy(true);
    clear();
    try {
      const action = entry.status === "PUBLISHED" ? "unpublish" : "publish";
      const item = await cmsApi.patch(HERO_SLIDES_MODULE.id, entry.id, { action, version: entry.version });
      setEntries((list) => (list ?? []).map((e) => (e.id === item.id ? item : e)));
      changed(action === "publish" ? "Slide is now active on the homepage." : "Slide is now inactive (hidden from the homepage).");
    } catch (e) {
      setFeedback({ tone: "error", message: (e as Error).message });
    } finally {
      setBusy(false);
    }
  };

  const confirmDelete = async () => {
    if (!deleting) return;
    setBusy(true);
    clear();
    try {
      await adminFetch(`/api/admin/cms/${HERO_SLIDES_MODULE.id}/${encodeURIComponent(deleting.id)}?version=${deleting.version}`, { method: "DELETE" });
      setEntries((list) => (list ?? []).filter((e) => e.id !== deleting.id));
      setDeleting(null);
      changed("Slide deleted. Its images and videos stay in the Media Library.");
    } catch (e) {
      setFeedback({ tone: "error", message: (e as Error).message });
    } finally {
      setBusy(false);
    }
  };

  const activeCount = sorted.filter((e) => e.status === "PUBLISHED").length;

  return (
    <div className="space-y-6" data-hero-slides-manager>
      <PageIntro
        eyebrow="Website"
        title="Hero Slides"
        description="Several slides at the top of the homepage, each with its own image or video, text and button. Add slides, choose their order and switch them on or off. While at least one slide is active, it replaces the single Hero Section; with none active, the Hero Section is shown as before."
        actions={
          editing === null ? (
            <button type="button" onClick={() => setEditing("new")} disabled={(entries?.length ?? 0) >= MAX_HERO_SLIDES} className={BTN_PRIMARY} data-action="add-slide">
              <Plus aria-hidden="true" className="size-4" /> Add slide
            </button>
          ) : null
        }
      />
      <FeedbackBanner feedback={feedback} onDismiss={clear} />
      {library.error ? <FeedbackBanner feedback={{ tone: "error", message: `Media Library: ${library.error}` }} onDismiss={() => void library.reload()} /> : null}

      {editing !== null ? (
        <SlideEditor
          key={editing === "new" ? "new" : editing.id}
          entry={editing === "new" ? null : editing}
          library={library}
          onClose={() => setEditing(null)}
          onSaved={(item, message) => {
            setEntries((list) => [...(list ?? []).filter((e) => e.id !== item.id), item]);
            setEditing(null);
            changed(message);
          }}
        />
      ) : null}

      <Card
        icon={<GalleryHorizontal className="size-4.5" strokeWidth={1.5} />}
        title="Slides"
        description={entries ? `${entries.length} of ${MAX_HERO_SLIDES} · ${activeCount} active. The homepage shows active slides in this order.` : undefined}
      >
        {loadError ? (
          <FeedbackBanner feedback={{ tone: "error", message: loadError }} onDismiss={() => void reload()} />
        ) : entries === null ? (
          <Spinner label="Loading slides…" />
        ) : sorted.length === 0 ? (
          <EmptyState icon={<Images className="size-6" strokeWidth={1.4} />} title="No slides yet">
            Add your first slide. Until a slide is active, the homepage keeps showing the single Hero Section.
          </EmptyState>
        ) : (
          <ul className="divide-y divide-[#efe6d4]" data-slides-list>
            {sorted.map((entry, i) => {
              const d = entry.draft as Partial<HeroSlidePayload>;
              const isActive = entry.status === "PUBLISHED";
              const title = slideTitle(d);
              const hasVideo = Boolean(d.desktop?.video || d.mobile?.video);
              return (
                <li key={entry.id} className="flex flex-wrap items-center gap-3 py-3 sm:flex-nowrap" data-slide-row={entry.id}>
                  <span className="w-6 text-center text-[13px] font-semibold text-brand-text/50 tabular-nums" aria-label={`Position ${i + 1}`}>
                    {i + 1}
                  </span>
                  <div aria-hidden="true" className="relative h-[54px] w-24 shrink-0 overflow-hidden rounded-lg bg-brand-cream ring-1 ring-brand-gold/30">
                    {d.desktop?.image?.key ? (
                      <Image src={mediaUrl(library, d.desktop.image.key)} alt="" fill sizes="96px" className="object-cover" style={d.desktop.focal ? { objectPosition: `${d.desktop.focal.x}% ${d.desktop.focal.y}%` } : undefined} />
                    ) : null}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[14px] font-semibold text-brand-black">{title}</p>
                    <p className="truncate text-[12px] text-brand-text/60">
                      {[d.subtitle, d.cta ? `Button: ${d.cta.label}` : null, d.mobile?.image ? "Own mobile image" : null].filter(Boolean).join(" · ") || "No text"}
                    </p>
                  </div>
                  {hasVideo ? (
                    <StatusBadge>
                      <Video aria-hidden="true" className="mr-1 inline size-3" />
                      Video
                    </StatusBadge>
                  ) : null}
                  <StatusBadge tone={isActive ? "success" : "dark"}>{isActive ? (entry.hasUnpublishedChanges ? "Active · unsaved draft" : "Active") : "Inactive"}</StatusBadge>
                  <div className="flex items-center gap-1.5">
                    <button type="button" onClick={() => void move(i, -1)} disabled={busy || i === 0} className={BTN_ICON} aria-label={`Move "${title}" up`}>
                      <ArrowUp aria-hidden="true" className="size-4" />
                    </button>
                    <button type="button" onClick={() => void move(i, 1)} disabled={busy || i === sorted.length - 1} className={BTN_ICON} aria-label={`Move "${title}" down`}>
                      <ArrowDown aria-hidden="true" className="size-4" />
                    </button>
                    <button type="button" onClick={() => void toggleActive(entry)} disabled={busy} className={BTN_ICON} aria-label={isActive ? `Deactivate "${title}"` : `Activate "${title}"`} title={isActive ? "Deactivate" : "Activate"} data-action="toggle-slide">
                      {isActive ? <EyeOff aria-hidden="true" className="size-4" /> : <Eye aria-hidden="true" className="size-4" />}
                    </button>
                    <button type="button" onClick={() => setEditing(entry)} disabled={busy} className={BTN_ICON} aria-label={`Edit "${title}"`} data-action="edit-slide">
                      <Pencil aria-hidden="true" className="size-4" />
                    </button>
                    <button type="button" onClick={() => setDeleting(entry)} disabled={busy} className={`${BTN_ICON} hover:border-[#9a3b2b] hover:text-[#9a3b2b]`} aria-label={`Delete "${title}"`} data-action="delete-slide">
                      <Trash2 aria-hidden="true" className="size-4" />
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </Card>

      <SlideSettings onChanged={() => setPreviewKey((k) => k + 1)} />

      <section className="rounded-2xl border border-[#e3d6bd] bg-white p-4 sm:p-6" aria-labelledby="slides-preview-heading">
        <h2 id="slides-preview-heading" className="font-serif text-[21px] font-semibold text-brand-black">
          Preview
        </h2>
        <div className="mt-4">
          <PreviewFrame
            devices={HERO_PREVIEW_DEVICES}
            title="Hero Slides"
            draftSrc="/admin/preview/hero-slides?version=draft"
            liveSrc="/admin/preview/hero-slides?version=live"
            reloadKey={`${previewKey}-${sorted.map((e) => e.version).join(".")}`}
            note="“Draft” shows every saved slide marked active, with its latest saved text and media; “Live” is exactly what the homepage shows now."
          />
        </div>
      </section>

      <ConfirmDialog
        open={deleting !== null}
        title="Delete this slide?"
        confirmLabel={busy ? "Deleting…" : "Delete slide"}
        busy={busy}
        onConfirm={() => void confirmDelete()}
        onCancel={() => setDeleting(null)}
      >
        <p className="text-[13.5px]">“{deleting ? slideTitle(deleting.draft as Partial<HeroSlidePayload>) : ""}” will be removed from the homepage and from this list. Its images and videos stay in the Media Library.</p>
      </ConfirmDialog>
    </div>
  );
}
