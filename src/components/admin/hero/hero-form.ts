/**
 * Form state, mapping and validation shared by Admin → Hero (Hero Section) and
 * Admin → Hero Slides (each slide has the same fields, plus an optional height
 * override). Validation uses the server's own schemas, so the messages shown
 * in the browser are exactly the rules the server enforces.
 */
import { CENTER_FOCAL, type FocalPoint } from "@/lib/cms/fields";
import { heroPayloadSchema, type HeroPayload } from "@/lib/cms/modules/hero";
import type { HeroHeight } from "@/lib/cms/modules/hero-height";
import { heroSlidePayloadSchema, type HeroSlidePayload } from "@/lib/cms/modules/hero-slides";

export interface HeroForm {
  desktopImageKey?: string;
  desktopAlt: string;
  desktopFocal: FocalPoint;
  desktopVideoKey?: string;
  mobileImageKey?: string;
  mobileAlt: string;
  mobileFocal: FocalPoint;
  mobileVideoKey?: string;
  heading: string;
  subtitle: string;
  ctaLabel: string;
  ctaHref: string;
  /** Slides only: own heights. Undefined = "Use global settings". */
  height?: HeroHeight;
}

export const EMPTY: HeroForm = {
  desktopAlt: "",
  desktopFocal: CENTER_FOCAL,
  mobileAlt: "",
  mobileFocal: CENTER_FOCAL,
  heading: "",
  subtitle: "",
  ctaLabel: "",
  ctaHref: "",
};

/** A saved Hero Section or slide payload as form state (the slide schema accepts both). */
export function fromDraft(draft: Record<string, unknown> | undefined): HeroForm {
  const parsed = heroSlidePayloadSchema.safeParse(draft);
  if (!parsed.success) return EMPTY;
  const p = parsed.data;
  return {
    desktopImageKey: p.desktop.image?.key,
    desktopAlt: p.desktop.image?.alt ?? "",
    desktopFocal: p.desktop.focal,
    desktopVideoKey: p.desktop.video?.key,
    mobileImageKey: p.mobile.image?.key,
    mobileAlt: p.mobile.image?.alt ?? "",
    mobileFocal: p.mobile.focal,
    mobileVideoKey: p.mobile.video?.key,
    heading: p.heading ?? "",
    subtitle: p.subtitle ?? "",
    ctaLabel: p.cta?.label ?? "",
    ctaHref: p.cta?.href ?? "",
    ...(p.height ? { height: p.height } : {}),
  };
}

/** Form state as a payload to validate and save (the height only for slides that override it). */
export function toDraft(f: HeroForm) {
  return {
    desktop: {
      ...(f.desktopImageKey ? { image: { key: f.desktopImageKey, alt: f.desktopAlt } } : {}),
      focal: f.desktopFocal,
      ...(f.desktopVideoKey ? { video: { key: f.desktopVideoKey } } : {}),
    },
    mobile: {
      ...(f.mobileImageKey ? { image: { key: f.mobileImageKey, alt: f.mobileAlt } } : {}),
      focal: f.mobileFocal,
      ...(f.mobileVideoKey ? { video: { key: f.mobileVideoKey } } : {}),
    },
    heading: f.heading,
    subtitle: f.subtitle,
    cta: { label: f.ctaLabel, href: f.ctaHref },
    ...(f.height ? { height: f.height } : {}),
  };
}

export type Errors = Partial<Record<"desktopImage" | "desktopAlt" | "desktopVideo" | "mobileImage" | "mobileAlt" | "mobileVideo" | "heading" | "subtitle" | "ctaLabel" | "ctaHref" | "height", string>>;
const PATHS: Record<string, keyof Errors> = {
  "desktop.image.key": "desktopImage",
  "desktop.image": "desktopImage",
  "desktop.image.alt": "desktopAlt",
  "desktop.video.key": "desktopVideo",
  "mobile.image.key": "mobileImage",
  "mobile.image.alt": "mobileAlt",
  "mobile.video.key": "mobileVideo",
  heading: "heading",
  subtitle: "subtitle",
  "cta.label": "ctaLabel",
  "cta.href": "ctaHref",
  "height.desktop": "height",
  "height.tablet": "height",
  "height.mobile": "height",
};

function collect(issues: readonly { path: readonly PropertyKey[]; message: string }[]): Errors {
  const errors: Errors = {};
  for (const issue of issues) {
    const field = PATHS[issue.path.map(String).join(".")];
    if (field && !errors[field]) errors[field] = issue.message;
  }
  if (Object.keys(errors).length === 0) errors.desktopImage = issues[0]?.message ?? "Check the highlighted fields";
  return errors;
}

/** Hero Section (no height: the Hero Section always uses the global heights). */
export function validate(f: HeroForm): { ok: true; payload: HeroPayload } | { ok: false; errors: Errors } {
  const { height: _height, ...rest } = f;
  void _height;
  const parsed = heroPayloadSchema.safeParse(toDraft(rest));
  return parsed.success ? { ok: true, payload: parsed.data } : { ok: false, errors: collect(parsed.error.issues) };
}

/** Hero Slide (optional height override). */
export function validateSlide(f: HeroForm): { ok: true; payload: HeroSlidePayload } | { ok: false; errors: Errors } {
  const parsed = heroSlidePayloadSchema.safeParse(toDraft(f));
  return parsed.success ? { ok: true, payload: parsed.data } : { ok: false, errors: collect(parsed.error.issues) };
}
