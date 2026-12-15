"use client";

/**
 * Sections of the hero editors (Admin → Hero and Admin → Hero Slides), in the
 * order an administrator works through them:
 *   Hero images · Hero height · Image position · Text and button
 * Plain language only: no CSS, no aspect ratios. The fit hints say, per kind of
 * screen, whether the image fills the hero and which heights would make it.
 */
import { CheckCircle2, Crop, Images, Info, Monitor, RotateCcw, Ruler, Smartphone, Tablet, Type } from "lucide-react";
import type { ReactNode } from "react";
import { Card, TextField } from "@/components/admin/cms/FormFields";
import { FocalPointPicker, MediaField, type MediaLibraryState } from "@/components/admin/cms/MediaPicker";
import { BTN_SECONDARY, INPUT } from "@/components/admin/cms/ui";
import { clampHeroHeight, HERO_DEVICE_WIDTHS, HERO_DEVICES, HERO_HEIGHT_DEFAULT, HERO_HEIGHT_RANGE, HERO_HEIGHT_STEP, sameHeroHeight, type HeroDevice, type HeroHeight } from "@/lib/cms/modules/hero-height";
import { formatBytes } from "@/lib/media/client-upload";
import { heroFitAdvice } from "@/components/hero/hero-sizing";
import type { Errors, HeroForm } from "./hero-form";

const DEVICE: Record<HeroDevice, { label: string; Icon: typeof Monitor; typical: number }> = {
  desktop: { label: "Desktop", Icon: Monitor, typical: 1440 },
  tablet: { label: "Tablet / iPad", Icon: Tablet, typical: 820 },
  mobile: { label: "Mobile", Icon: Smartphone, typical: 390 },
};

export function AltField({ id, value, error, onChange }: { id: string; value: string; error?: string; onChange: (v: string) => void }) {
  return (
    <div>
      <label htmlFor={id} className="text-[13px] font-semibold text-brand-black">
        Alt text <span className="text-[#8a2f22]">*</span>
      </label>
      <input
        id={id}
        type="text"
        value={value}
        maxLength={240}
        onChange={(e) => onChange(e.target.value)}
        aria-invalid={error ? true : undefined}
        aria-describedby={`${id}-help${error ? ` ${id}-error` : ""}`}
        placeholder="Describe what the image shows"
        className={`${INPUT} mt-1 ${error ? "border-[#c97f70]" : ""}`}
      />
      <p id={`${id}-help`} className="mt-1 text-[12px] text-brand-text/55">
        Read aloud by screen readers. Describe the image itself, without promotional claims.
      </p>
      {error ? (
        <p id={`${id}-error`} className="mt-1 text-[12.5px] text-[#8a2f22]">
          {error}
        </p>
      ) : null}
    </div>
  );
}

/* ---------------------------------------------------------------- images --- */

export function HeroImagesSection({ idPrefix, form, errors, library, set }: { idPrefix: string; form: HeroForm; errors: Errors; library: MediaLibraryState; set: (patch: Partial<HeroForm>) => void }) {
  const videoLimit = library.limits ? formatBytes(library.limits.videoBytes) : "4 MB";
  return (
    <Card icon={<Images className="size-4.5" strokeWidth={1.5} />} title="Hero images" description="Both images are optional. Desktop and tablet screens show the desktop image, or the mobile image when there is none; phones show the mobile image, or the desktop image when there is none. With neither, the default hero image is shown.">
      <div className="grid gap-6 lg:grid-cols-2">
        <MediaField
          id={`${idPrefix}-desktop-image`}
          label="Desktop image"
          kind="image"
          folder="hero"
          library={library}
          value={form.desktopImageKey}
          error={errors.desktopImage}
          help="A wide landscape photo works best (for example 2400×1350 or larger). Also shown while a video loads. If empty, desktops and tablets show the mobile image."
          onChange={(key, asset) => set({ desktopImageKey: key, ...(key && !form.desktopAlt && asset?.alt ? { desktopAlt: asset.alt } : {}), ...(key ? {} : { desktopAlt: "" }) })}
        >
          <AltField id={`${idPrefix}-desktop-alt`} value={form.desktopAlt} error={errors.desktopAlt} onChange={(desktopAlt) => set({ desktopAlt })} />
        </MediaField>
        <MediaField
          id={`${idPrefix}-mobile-image`}
          label="Mobile image (recommended)"
          kind="image"
          folder="hero"
          library={library}
          value={form.mobileImageKey}
          error={errors.mobileImage}
          help="A portrait photo made for phones (for example 1080×1350). If empty, phones show the desktop image around its mobile focal point."
          onChange={(key, asset) => set({ mobileImageKey: key, ...(key && !form.mobileAlt && asset?.alt ? { mobileAlt: asset.alt } : {}), ...(key ? {} : { mobileAlt: "" }) })}
        >
          <AltField id={`${idPrefix}-mobile-alt`} value={form.mobileAlt} error={errors.mobileAlt} onChange={(mobileAlt) => set({ mobileAlt })} />
        </MediaField>
        <MediaField
          id={`${idPrefix}-desktop-video`}
          label="Desktop video (optional)"
          kind="video"
          folder="hero"
          library={library}
          value={form.desktopVideoKey}
          error={errors.desktopVideo}
          help={`Muted and looping over the image on tablets and desktops. The image shows while it loads, if it fails, and for visitors who prefer reduced motion. MP4 or WebM up to ${videoLimit}.`}
          onChange={(desktopVideoKey) => set({ desktopVideoKey })}
        />
        <MediaField
          id={`${idPrefix}-mobile-video`}
          label="Mobile video (optional)"
          kind="video"
          folder="hero"
          library={library}
          value={form.mobileVideoKey}
          error={errors.mobileVideo}
          help={`Phones never download the desktop video: without a mobile video they show the image only. Keep it short and small. MP4 or WebM up to ${videoLimit}.`}
          onChange={(mobileVideoKey) => set({ mobileVideoKey })}
        />
      </div>
    </Card>
  );
}

/* ---------------------------------------------------------------- height --- */

export function HeightSliders({ idPrefix, value, onChange, disabled = false }: { idPrefix: string; value: HeroHeight; onChange: (v: HeroHeight) => void; disabled?: boolean }) {
  return (
    <div className="grid gap-3 md:grid-cols-3" data-height-sliders={idPrefix}>
      {HERO_DEVICES.map((device) => {
        const { label, Icon } = DEVICE[device];
        const { min, max } = HERO_HEIGHT_RANGE[device];
        const id = `${idPrefix}-height-${device}`;
        return (
          <div key={device} className={`rounded-xl border border-[#e3d6bd] bg-[#fffdf8] p-3.5 ${disabled ? "opacity-60" : ""}`}>
            <div className="flex items-center justify-between gap-2">
              <label htmlFor={id} className="flex items-center gap-2 text-[13.5px] font-semibold text-brand-black">
                <Icon aria-hidden="true" className="size-4 text-brand-text/60" strokeWidth={1.5} />
                {label}
              </label>
              <output htmlFor={id} className="rounded-lg bg-brand-black px-2 py-0.5 text-[13px] font-semibold text-white tabular-nums" data-height-value={device}>
                {value[device]} px
              </output>
            </div>
            <p className="mt-0.5 text-[11.5px] text-brand-text/55">Screens {HERO_DEVICE_WIDTHS[device].label}</p>
            <input
              id={id}
              type="range"
              min={min}
              max={max}
              step={HERO_HEIGHT_STEP}
              value={value[device]}
              disabled={disabled}
              onChange={(e) => onChange({ ...value, [device]: clampHeroHeight(device, Number(e.target.value)) })}
              aria-valuetext={`${value[device]} pixels`}
              className="mt-3 w-full accent-[#161513] disabled:cursor-not-allowed"
              data-height-slider={device}
            />
            <div className="mt-1 flex justify-between text-[11px] text-brand-text/50 tabular-nums">
              <span>{min}</span>
              <span>Recommended {HERO_HEIGHT_DEFAULT[device]}</span>
              <span>{max}</span>
            </div>
          </div>
        );
      })}
    </div>
  );
}

/** Admin → Hero: the global heights (also used by every Hero Slide without its own heights). */
export function HeroHeightSection({ value, onChange, slidesActive }: { value: HeroHeight; onChange: (v: HeroHeight) => void; slidesActive: boolean }) {
  const isDefault = sameHeroHeight(value, HERO_HEIGHT_DEFAULT);
  return (
    <Card
      icon={<Ruler className="size-4.5" strokeWidth={1.5} />}
      title="Hero height"
      description={`How tall the hero is on each kind of screen. Also used by every Hero Slide that keeps “Use global settings”${slidesActive ? " (slides are active now, so these heights are what the homepage shows)" : ""}.`}
      actions={
        <button type="button" onClick={() => onChange({ ...HERO_HEIGHT_DEFAULT })} disabled={isDefault} className={BTN_SECONDARY} data-action="reset-height">
          <RotateCcw aria-hidden="true" className="size-4" /> Reset to recommended
        </button>
      }
    >
      <HeightSliders idPrefix="hero" value={value} onChange={onChange} />
      <p className="flex items-start gap-1.5 text-[12px] leading-snug text-brand-text/60">
        <Info aria-hidden="true" className="mt-0.5 size-3.5 shrink-0" />
        Recommended: Desktop {HERO_HEIGHT_DEFAULT.desktop}px, Tablet {HERO_HEIGHT_DEFAULT.tablet}px, Mobile {HERO_HEIGHT_DEFAULT.mobile}px. The preview below updates as you move a slider; the website changes only when you publish.
      </p>
    </Card>
  );
}

/* -------------------------------------------------------- image position --- */

type Asset = { url: string; width?: number; height?: number } | undefined;
const aspectOf = (a: Asset) => (a?.width && a.height ? a.width / a.height : undefined);

/** One line per kind of screen: does the image fill the hero at this height, and if not, what would. */
export function FitHints({ desktop, mobile, heights }: { desktop: Asset; mobile: Asset; heights: HeroHeight }) {
  const rows = HERO_DEVICES.flatMap((device) => {
    const image = device === "mobile" ? (mobile ?? desktop) : desktop;
    const a = aspectOf(image);
    if (!a) return [];
    const { label, typical } = DEVICE[device];
    const advice = heroFitAdvice(a, device, heights[device], typical);
    const range = HERO_HEIGHT_RANGE[device];
    const lo = Math.max(range.min, Math.ceil(advice.fillHeights.min / 10) * 10);
    const hi = Math.min(range.max, Math.floor(advice.fillHeights.max / 10) * 10);
    let text: ReactNode;
    if (advice.cover) {
      const share = Math.round(advice.visibleShare * 100);
      const which = mobile ? "the mobile image" : "the desktop image";
      const tip = share >= 85 ? "" : mobile ? " A portrait mobile image (for example 1080×1350) shows more of it." : " Add a portrait mobile image (for example 1080×1350) to show a picture made for phones.";
      text = share >= 97 ? `${which} fills the hero.` : `phones show about ${share}% of ${which}, cropped around the mobile focal point.${tip}`;
    } else if (advice.fills) {
      text = "the image fills the hero.";
    } else {
      const sides = advice.shown.height < heights[device] ? "above and below" : "at the sides";
      const fix = lo <= hi ? `To fill it, use a ${label.toLowerCase()} height between ${lo} and ${hi}px` : "No height in the allowed range fills it";
      const extra = ", or choose an image of another shape.";
      text = `the whole image is shown with a soft blurred fill ${sides}. ${fix}${extra}`;
    }
    return [{ device, label, typical, fills: advice.fills, cover: advice.cover, share: Math.round(advice.visibleShare * 100), text }];
  });
  if (rows.length === 0) return null;
  return (
    <ul className="space-y-1.5 rounded-xl border border-[#efe6d4] bg-[#fffdf8] p-3 text-[12.5px] leading-snug text-brand-text/75" data-fit-hints>
      {rows.map((r) => (
        <li key={r.device} className="flex items-start gap-2" data-fit-hint={r.device} data-fills={r.fills ? "true" : "false"}>
          {r.fills && (!r.cover || r.share >= 85) ? <CheckCircle2 aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-emerald-700" /> : <Info aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-amber-700" />}
          <span>
            <b className="font-semibold text-brand-black">
              {r.label} ({r.typical}px wide):
            </b>{" "}
            {r.text}
          </span>
        </li>
      ))}
    </ul>
  );
}

export function ImagePositionSection({ idPrefix, form, library, heights, set }: { idPrefix: string; form: HeroForm; library: MediaLibraryState; heights: HeroHeight; set: (patch: Partial<HeroForm>) => void }) {
  const desktopAsset = form.desktopImageKey ? library.byKey.get(form.desktopImageKey) : undefined;
  const mobileAsset = form.mobileImageKey ? library.byKey.get(form.mobileImageKey) : undefined;
  const desktopFocalSrc = (desktopAsset ?? mobileAsset)?.url;
  const mobileFocalSrc = (mobileAsset ?? desktopAsset)?.url;
  return (
    <Card icon={<Crop className="size-4.5" strokeWidth={1.5} />} title="Image position" description="Click the most important part of each image (a bottle, the logo): it stays in view when the image is trimmed to fit the hero.">
      {desktopFocalSrc || mobileFocalSrc ? (
        <>
          <div className="grid gap-6 lg:grid-cols-2">
            {desktopFocalSrc ? (
              <FocalPointPicker
                id={`${idPrefix}-desktop-focal`}
                src={desktopFocalSrc}
                label={desktopAsset ? "Desktop and tablet focal point" : "Desktop and tablet focal point (on the mobile image)"}
                value={form.desktopFocal}
                onChange={(desktopFocal) => set({ desktopFocal })}
              />
            ) : null}
            {mobileFocalSrc ? (
              <FocalPointPicker
                id={`${idPrefix}-mobile-focal`}
                src={mobileFocalSrc}
                label={mobileAsset ? "Mobile focal point" : "Mobile focal point (on the desktop image)"}
                value={form.mobileFocal}
                onChange={(mobileFocal) => set({ mobileFocal })}
              />
            ) : null}
          </div>
          <FitHints desktop={desktopAsset ?? mobileAsset} mobile={mobileAsset} heights={heights} />
        </>
      ) : (
        <p className="text-[13px] text-brand-text/60">Choose a desktop or mobile image to set its focal point. Without one, the default hero image is shown.</p>
      )}
    </Card>
  );
}

/* --------------------------------------------------------- text & button --- */

export function TextButtonSection({ idPrefix, form, errors, set }: { idPrefix: string; form: HeroForm; errors: Errors; set: (patch: Partial<HeroForm>) => void }) {
  return (
    <Card icon={<Type className="size-4.5" strokeWidth={1.5} />} title="Text and button" description="All optional. Leave them empty for an image-only hero.">
      <TextField id={`${idPrefix}-heading`} label="Heading" value={form.heading} max={120} error={errors.heading} onChange={(heading) => set({ heading })} help="Shown as the large heading over the image. Use only confirmed wording." />
      <TextField id={`${idPrefix}-subtitle`} label="Subtitle" value={form.subtitle} max={240} error={errors.subtitle} multiline onChange={(subtitle) => set({ subtitle })} />
      <div className="grid gap-5 sm:grid-cols-2">
        <TextField id={`${idPrefix}-cta-label`} label="Button label" value={form.ctaLabel} max={40} error={errors.ctaLabel} onChange={(ctaLabel) => set({ ctaLabel })} help="Both label and destination, or neither." />
        <TextField
          id={`${idPrefix}-cta-href`}
          label="Button destination"
          value={form.ctaHref}
          max={300}
          error={errors.ctaHref}
          onChange={(ctaHref) => set({ ctaHref })}
          help="A page on this site starting with / (for example /perfumes), or a full https:// address (opens in a new tab)."
        />
      </div>
    </Card>
  );
}
