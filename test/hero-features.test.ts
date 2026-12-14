import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import type { ContentEntry } from "@/lib/cms/schemas";
import { heroSlidesOverridingHero } from "@/lib/cms/modules/hero-slides";
import { HERO_BOX_HEIGHT, HERO_FIT_STYLE, HERO_FIT_VARS, HERO_MAX_SIDE_TRIM, HERO_MAX_VERTICAL_TRIM, heroBackdropClass, heroBackdropNeed, heroFitAdvice, heroFitSize, heroFills, heroHeightStyle } from "@/components/hero/hero-sizing";
import { clampHeroHeight, HERO_HEIGHT_DEFAULT, HERO_HEIGHT_MODULE, HERO_HEIGHT_RANGE, heroHeightSchema, resolveHeroHeight } from "@/lib/cms/modules/hero-height";
import { heroPayloadSchema } from "@/lib/cms/modules/hero";
import { heroSlidePayloadSchema, slideHeroHeight } from "@/lib/cms/modules/hero-slides";
import { CMS_MODULES } from "@/lib/cms/registry";
import { decodePreviewForm, encodePreviewForm } from "@/lib/cms/preview-form";
import { previewHeroHeight } from "@/lib/cms/hero-preview";

const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");

console.log("--- Testing hero heights, sizing and the benefits row ---");

console.log("1. Hero height settings: defaults, limits, published-or-default...");
{
  assert.deepEqual(HERO_HEIGHT_DEFAULT, { desktop: 620, tablet: 400, mobile: 520 }, "recommended starting heights");
  for (const d of ["desktop", "tablet", "mobile"] as const) {
    const { min, max } = HERO_HEIGHT_RANGE[d];
    assert.ok(min <= HERO_HEIGHT_DEFAULT[d] && HERO_HEIGHT_DEFAULT[d] <= max, `${d}: default within its slider`);
    assert.equal(clampHeroHeight(d, min - 500), min);
    assert.equal(clampHeroHeight(d, max + 500), max);
    assert.equal(clampHeroHeight(d, 651) % 10, 0, "slider step of 10px");
  }
  // Target ranges, tuned to the live banners (8:3 wide, 3:4 phone): mobile 500–540, tablet 400–420, desktop 600–640.
  assert.ok(HERO_HEIGHT_DEFAULT.mobile >= 500 && HERO_HEIGHT_DEFAULT.mobile <= 540);
  assert.ok(HERO_HEIGHT_DEFAULT.tablet >= 400 && HERO_HEIGHT_DEFAULT.tablet <= 420);
  assert.ok(HERO_HEIGHT_DEFAULT.desktop >= 600 && HERO_HEIGHT_DEFAULT.desktop <= 640);
  assert.equal(heroHeightSchema.safeParse({ desktop: 800, tablet: 650, mobile: 500 }).success, true);
  assert.equal(heroHeightSchema.safeParse({ desktop: 5000, tablet: 650, mobile: 500 }).success, false, "out of range rejected");
  assert.equal(heroHeightSchema.safeParse({ desktop: 800.5, tablet: 650, mobile: 500 }).success, false, "whole pixels only");
  assert.equal(heroHeightSchema.safeParse({ desktop: 800, tablet: 650 }).success, false, "all three required");
  assert.equal(heroHeightSchema.safeParse({ desktop: 800, tablet: 650, mobile: 500, extra: 1 }).success, false, "strict");
  assert.deepEqual(resolveHeroHeight([]), HERO_HEIGHT_DEFAULT, "never published: defaults");
  assert.deepEqual(resolveHeroHeight([{ payload: { desktop: 1 } }]), HERO_HEIGHT_DEFAULT, "invalid stored value: defaults");
  assert.deepEqual(resolveHeroHeight([{ payload: { desktop: 840, tablet: 620, mobile: 480 } }]), { desktop: 840, tablet: 620, mobile: 480 });
  assert.ok(CMS_MODULES.some((m) => m.id === HERO_HEIGHT_MODULE.id && m.kind === "singleton"), "registered (generic admin API, draft/publish, cache tags)");
  console.log("   ✓ 620/400/520 defaults, bounded sliders, strict schema, defaults until published");
}

console.log("2. Slides: global heights by default, optional override, old records unchanged...");
{
  const base = { desktop: { image: { key: "hero/2026-12/wide-banner.png", alt: "A" }, focal: { x: 50, y: 50 } }, mobile: { focal: { x: 50, y: 50 } } };
  const global = { desktop: 820, tablet: 640, mobile: 500 };
  const old = heroSlidePayloadSchema.parse(base);
  assert.equal(old.height, undefined, "slides saved before heights existed are still valid");
  assert.deepEqual(slideHeroHeight(old, global), global, "no override: the global heights");
  const own = heroSlidePayloadSchema.parse({ ...base, height: { desktop: 700, tablet: 600, mobile: 460 } });
  assert.deepEqual(slideHeroHeight(own, global), { desktop: 700, tablet: 600, mobile: 460 }, "override wins");
  assert.equal(heroSlidePayloadSchema.safeParse({ ...base, height: { desktop: 2000, tablet: 600, mobile: 460 } }).success, false, "override validated");
  assert.equal(heroPayloadSchema.safeParse({ ...base, height: global }).success, false, "the Hero Section itself always uses the global heights");
  assert.equal(heroPayloadSchema.safeParse(base).success, true, "existing Hero Section payloads unchanged");
  console.log("   ✓ inherit by default, per-slide override, backward compatible");
}

console.log("3. Fit: never stretched, bounded trim around the focal point, blurred fill otherwise...");
{
  // Class literals must match the constants (Tailwind needs literal class names).
  assert.equal(HERO_FIT_VARS.bounded, `[--fsk:${1 - HERO_MAX_SIDE_TRIM}] [--fvk:${1 - HERO_MAX_VERTICAL_TRIM}]`);
  assert.equal(HERO_FIT_VARS.coverOnPhones, `[--fsk:0.01] [--fvk:0.01] sm:[--fsk:${1 - HERO_MAX_SIDE_TRIM}] sm:[--fvk:${1 - HERO_MAX_VERTICAL_TRIM}]`);
  assert.equal(HERO_FIT_STYLE.objectFit, "cover", "cover, never stretched");
  const kept = (a: number, box: { width: number; height: number }) => {
    const s = heroFitSize(a, box);
    const elA = s.width / s.height;
    return { ...s, sides: elA < a ? 1 - elA / a : 0, topBottom: elA > a ? 1 - a / elA : 0 };
  };
  for (const a of [4, 2.667, 16 / 9, 4 / 3, 1, 0.8, 0.5625]) {
    for (const box of [{ width: 1920, height: 800 }, { width: 1440, height: 800 }, { width: 1024, height: 800 }, { width: 820, height: 650 }, { width: 640, height: 650 }, { width: 390, height: 500 }, { width: 320, height: 500 }]) {
      const k = kept(a, box);
      assert.ok(k.sides <= HERO_MAX_SIDE_TRIM + 1e-9, `${a} in ${box.width}×${box.height}: side trim ${k.sides} within ${HERO_MAX_SIDE_TRIM}`);
      assert.ok(k.topBottom <= HERO_MAX_VERTICAL_TRIM + 1e-9, `${a}: top/bottom trim ${k.topBottom} within ${HERO_MAX_VERTICAL_TRIM}`);
      assert.ok(k.width <= box.width + 1e-9 && k.height <= box.height + 1e-9, "never overflows the box");
      assert.equal(heroFills(a, box.width, box.height), Math.abs(k.width - box.width) < 1e-6 && Math.abs(k.height - box.height) < 1e-6, "heroFills agrees with the CSS formula");
    }
  }
  // Live banner (2048×768): fills a 1440×800 desktop; a 3:4 phone image fills a 390×500 phone.
  const live = 2048 / 768;
  assert.ok(heroFills(live, 1440, 800), "live banner fills the 1440px desktop hero at 800px");
  // At the defaults the live banner fills every desktop from 1024px and every tablet width (no blurred bands); a 3:4 phone image is shown whole.
  for (const w of [1024, 1366, 1440, 1920]) assert.ok(heroFills(live, w, HERO_HEIGHT_DEFAULT.desktop), `live banner fills a ${w}px desktop at the default height`);
  for (const w of [640, 768, 820, 1023]) assert.ok(heroFills(live, w, HERO_HEIGHT_DEFAULT.tablet), `live banner fills a ${w}px tablet at the default height`);
  assert.ok(heroFills(0.75, 390, HERO_HEIGHT_DEFAULT.mobile) && Math.abs(390 / HERO_HEIGHT_DEFAULT.mobile - 0.75) < 1e-9, "3:4 phone image exactly fits the 390px phone hero");
  assert.ok(heroFills(0.75, 390, 500), "3:4 portrait mobile image fills the 390px phone hero at 500px");
  // Backdrop only where space can appear, per kind of screen; never on phones (always covered).
  const need = heroBackdropNeed(live, HERO_HEIGHT_DEFAULT);
  assert.equal(need.mobile, false, "phones: full cover around the mobile focal point, no backdrop");
  assert.equal(need.tablet, false, "wide banner fills the default tablet hero at every tablet width: no backdrop");
  assert.equal(heroBackdropNeed(live, { ...HERO_HEIGHT_DEFAULT, tablet: 650 }).tablet, true, "wide banner in a 650px tablet hero leaves space: backdrop there");
  assert.deepEqual(heroBackdropNeed(undefined, HERO_HEIGHT_DEFAULT), { desktop: false, tablet: false, mobile: false }, "unknown shape: plain cover, no backdrop");
  assert.equal(heroBackdropClass({ desktop: false, tablet: false, mobile: false }), null, "never needed: never downloaded");
  assert.equal(heroBackdropClass({ desktop: true, tablet: false, mobile: true }, "wider"), "hidden sm:hidden lg:block");
  // Admin advice: plain numbers an administrator can act on.
  const tablet = heroFitAdvice(live, "tablet", 650, 820);
  assert.equal(tablet.fills, false);
  assert.ok(tablet.fillHeights.max < 650 && heroFills(live, 820, tablet.fillHeights.max), "suggests a tablet height that fills");
  const phone = heroFitAdvice(live, "mobile", 500, 390);
  assert.equal(phone.cover, true);
  assert.equal(Math.round(phone.visibleShare * 100), 29, "says how much of a wide image phones keep");
  assert.equal(Math.round(heroFitAdvice(0.75, "mobile", 500, 390).visibleShare * 100), 96, "a 3:4 portrait mobile image is nearly whole");
  console.log("   ✓ ≤40% sides, ≤25% top/bottom, blurred fill per screen only where needed, actionable admin hints");
}

console.log("4. Hero wiring: admin heights reserved by CSS (no layout shift), same rendering everywhere...");
{
  assert.equal(HERO_BOX_HEIGHT, "h-[var(--hh-m)] sm:h-[var(--hh-t)] lg:h-[var(--hh-d)]", "mobile < 640, tablet 640–1023, desktop ≥ 1024");
  assert.deepEqual(heroHeightStyle({ desktop: 800, tablet: 650, mobile: 500 }), { "--hh-m": "500px", "--hh-t": "650px", "--hh-d": "800px" });
  const banner = read("src/components/hero/HeroBanner.tsx");
  assert.match(banner, /\[container-type:size\] \$\{HERO_BOX_HEIGHT\}`\} style=\{heroHeightStyle\(heights\) as CSSProperties\}/, "Hero Section: the admin's heights, reserved before images load");
  assert.match(banner, /fit=\{HERO_FIT_VARS\.coverOnPhones\}/, "one image: covers phones around the mobile focal point");
  assert.match(banner, /hideOn="wider" priority=\{priority\} fit=\{HERO_FIT_VARS\.coverOnPhones\}/, "dedicated mobile image: covers phones around its focal point");
  assert.match(banner, /hideOn="phone" priority=\{priority\} fit=\{HERO_FIT_VARS\.bounded\}/, "desktop image on wider screens: bounded fit");
  assert.match(banner, /<HeroVideo /, "video kept");
  const slides = read("src/components/hero/HeroSlides.tsx");
  assert.match(slides, /\$\{HERO_BOX_HEIGHT\} \$\{heightsVary && animate \?/, "Hero Slides: same box; eases only when a slide has its own heights");
  assert.match(slides, /heroHeightStyle\(slides\[active\]\?\.heights \?\? slides\[0\]\.heights\)/, "box follows the shown slide's heights (first slide on the server: no shift)");
  assert.match(read("src/components/hero/HeroStage.tsx"), /\$\{HERO_BOX_HEIGHT\}/, "built-in fallback hero: same heights");
  const section = read("src/components/hero/HeroSection.tsx");
  assert.match(section, /loadPublished\(HERO_HEIGHT_MODULE, \[\]\)/, "homepage reads the published heights (cached with the hero-height tag, refreshed on publish)");
  assert.match(section, /renderHeroSlides\(slides\.items, resolveHeroSettings\(settings\.items\), heights\)/);
  assert.match(section, /renderHeroPayload\(item\.payload, item\.visibility, heights\)/);
  assert.match(section, /slideHeroHeight\(payload, globalHeights\)/, "each slide: its override or the global heights");
  assert.match(section, /getImageAspect\(desktopKey\)/);
  const aspect = read("src/lib/media/image-aspect.ts");
  assert.match(aspect, /\{ start: 0, end: HEADER_BYTES - 1 \}/, "reads only the image header first");
  assert.match(aspect, /orientation \?\? 1\) >= 5/, "EXIF rotation respected (as the /media resizer does)");
  console.log("   ✓ CSS-reserved heights per screen, shared by Hero Section, Hero Slides and the fallback");
}

console.log("5. Admin preview: same rendering, unsaved changes, draft vs live clearly labelled...");
{
  // Unsaved form travels in the URL, round-trips, and anything malformed is ignored.
  const form = { hero: { heading: "Élégance ✨" }, height: { desktop: 760, tablet: 620, mobile: 480 } };
  const encoded = encodePreviewForm(form);
  assert.match(encoded, /^[A-Za-z0-9_-]+$/, "URL-safe");
  assert.deepEqual(decodePreviewForm(encoded), form, "UTF-8 round trip");
  for (const bad of [undefined, "", "%%%", "x".repeat(9000), encodePreviewForm([1, 2]), "bm90IGpzb24"]) assert.equal(decodePreviewForm(bad), null, `rejected: ${String(bad).slice(0, 12)}`);
  // Heights shown per version: live = published (else defaults); draft = unsaved > saved draft > live.
  const entry = { status: "PUBLISHED", published: { desktop: 820, tablet: 660, mobile: 510 }, draft: { desktop: 780, tablet: 600, mobile: 480 } } as unknown as ContentEntry;
  assert.deepEqual(previewHeroHeight(entry, "live"), { desktop: 820, tablet: 660, mobile: 510 });
  assert.deepEqual(previewHeroHeight(entry, "draft"), { desktop: 780, tablet: 600, mobile: 480 });
  assert.deepEqual(previewHeroHeight(entry, "draft", form.height), form.height);
  assert.deepEqual(previewHeroHeight(entry, "draft", { desktop: 1 }), { desktop: 780, tablet: 600, mobile: 480 }, "invalid unsaved heights ignored");
  assert.deepEqual(previewHeroHeight({ ...entry, status: "UNPUBLISHED" } as ContentEntry, "live"), HERO_HEIGHT_DEFAULT, "deactivated: the homepage uses the defaults");
  assert.deepEqual(previewHeroHeight(null, "draft"), HERO_HEIGHT_DEFAULT);

  const preview = read("src/app/admin/preview/hero/page.tsx");
  assert.equal(preview.split("await renderHeroPayload(").length - 1, 2, "admin preview uses the homepage's renderer");
  assert.match(preview, /heroPayloadSchema\.safeParse\(form\.hero\)/, "unsaved hero validated with the server schema");
  assert.match(preview, /const form = version === "draft" \? decodePreviewForm\(params\.form\) : null;/, "the live view never takes unsaved input");
  assert.match(preview, /<PreviewBadge version=\{version\}/, "draft / live label inside the frame");
  const slidesPreview = read("src/app/admin/preview/hero-slides/page.tsx");
  assert.match(slidesPreview, /heroSlidePayloadSchema\.safeParse\(form\.slide\)/);
  assert.match(slidesPreview, /renderHeroSlides\(live, settings, heights\)/, "slides live view: published heights");
  const badge = read("src/components/admin/cms/PreviewBadge.tsx");
  assert.match(badge, /fixed bottom-3 left-3/, "badge is out of the page flow (layout unchanged)");
  assert.match(badge, /Live now · what visitors see/);
  assert.match(badge, /Saved draft · not live yet/);
  console.log("   ✓ unsaved changes previewed safely; heights per version; draft and live labelled");
}

console.log("6. Admin: clear sections, sliders, global/override, confirm before publishing...");
{
  const editor = read("src/components/admin/hero/HeroEditor.tsx");
  const order = ["<HeroImagesSection", "<HeroHeightSection", "<ImagePositionSection", "<TextButtonSection", 'id="visibility-heading"', 'id="preview-heading"'].map((m) => editor.indexOf(m));
  assert.ok(order.every((i) => i > 0) && order.every((i, n) => n === 0 || i > order[n - 1]), "Images · Height · Position · Text · Visibility · Preview");
  assert.match(editor, /confirmPublish=\{confirmPublish\}/, "Publish asks for confirmation");
  assert.match(editor, /if \(heightDirty\) await heightCms\.saveDraft/, "Save draft saves the heights as a draft (live unchanged)");
  assert.match(editor, /if \(heightPending\) await heightCms\.publish/, "Publish publishes the heights");
  assert.match(editor, /state === "UNPUBLISHED" && !heightPending/, "a height change never re-activates a deactivated hero");
  assert.match(editor, /data-hero-overridden/, "warns when Hero Slides override the Hero Section");
  const sections = read("src/components/admin/hero/HeroFormSections.tsx");
  assert.match(sections, /type="range"/, "sliders");
  assert.match(sections, /\{value\[device\]\} px/, "visible pixel values");
  assert.match(sections, /Reset to recommended/);
  assert.match(sections, /data-fit-hints/, "plain-language fit hints");
  const bar = read("src/components/admin/cms/PublishBar.tsx");
  assert.match(bar, /onClick=\{confirmPublish \? \(\) => setConfirmingPublish\(true\) : onPublish\}/);
  const slidesAdmin = read("src/components/admin/hero/HeroSlidesManager.tsx");
  assert.match(slidesAdmin, /Use global settings/);
  assert.match(slidesAdmin, /set\(\{ height: e\.target\.checked \? undefined : \{ \.\.\.globalHeights \} \}\)/, "override starts from the global heights");
  assert.match(slidesAdmin, /validateSlide\(form\)/);
  assert.match(slidesAdmin, /data-global-heights/);
  console.log("   ✓ sections in order, sliders with values, reset, hints, confirm, global/override");
}

console.log("7. Benefits: one horizontal row, swipeable below lg...");
{
  const strip = read("src/components/benefits/BenefitsStrip.tsx");
  assert.match(strip, /\{ Icon: ShieldCheck, title: "Trusted Brand", description: "A fragrance brand you can trust\." \}/, "first benefit: Trusted Brand with a shield-check icon");
  assert.doesNotMatch(strip, /Signature Scents/, "Signature Scents benefit removed");
  assert.doesNotMatch(read("src/components/benefits/HomeBenefits.tsx"), /signatureScentsTitle/, "no fragrance-count title override");
  assert.doesNotMatch(strip, /grid-cols-2/, "never two rows");
  assert.match(strip, /className="flex snap-x snap-mandatory scroll-px-4 overflow-x-auto overscroll-x-contain/, "one swipeable row");
  assert.match(strip, /lg:grid lg:snap-none lg:grid-cols-4 lg:overflow-visible/, "desktop: four in one row");
  assert.match(strip, /w-\[min\(46vw,200px\)\] shrink-0 snap-start/, "phones: next item peeks in");
  assert.match(strip, /i > 0 \? "border-l border-brand-black\/15" : ""/, "hairline dividers between items");
  assert.match(strip, /className="overflow-x-clip bg-brand-ivory"/, "never widens the page");
  assert.match(strip, /tabIndex=\{0\}/, "keyboard scrollable");
  console.log("   ✓ single row, swipe with snap and peek, dividers, clipped, keyboard accessible");
}

console.log("Hero Slides override the Hero Section, and the Hero preview says so...");
{
  // Production state found on 2026-12-08: one published slide (no mobile image) and a Hero Section with a mobile image.
  const base = { entityType: "CONTENT", displayOrder: 0, visibility: { desktop: true, mobile: true }, createdAt: "2026-12-07T06:57:05.747Z", updatedAt: "2026-12-07T06:57:06.655Z", version: 2 };
  const slidePayload = { desktop: { image: { key: "hero/2026-12/wide-banner.png", alt: "A" }, focal: { x: 50, y: 50 } }, mobile: { focal: { x: 50, y: 50 } } };
  const slide = { ...base, id: "a56b8a28299f4c04", module: "hero-slides", status: "PUBLISHED", draft: slidePayload, published: slidePayload, publishedAt: "2026-12-07T06:57:06.655Z" } as unknown as ContentEntry;
  const now = new Date("2026-12-08T05:00:00Z");
  assert.deepEqual(heroSlidesOverridingHero([slide], now).map((e) => e.id), ["a56b8a28299f4c04"], "a published slide replaces the Hero Section");
  assert.deepEqual(heroSlidesOverridingHero([{ ...slide, status: "DRAFT" } as ContentEntry], now), [], "deactivated slide: the Hero Section shows");
  assert.deepEqual(heroSlidesOverridingHero([{ ...slide, schedule: { endAt: "2026-12-01T00:00:00Z" } } as ContentEntry], now), [], "expired slide: the Hero Section shows");
  assert.deepEqual(heroSlidesOverridingHero([{ ...slide, published: { desktop: {} } } as unknown as ContentEntry], now), [], "invalid slide is skipped, as on the homepage");
  assert.deepEqual(heroSlidesOverridingHero([], now), [], "no slides: the Hero Section shows");

  const section = read("src/components/hero/HeroSection.tsx");
  assert.ok(section.indexOf("renderHeroSlides(slides.items") < section.indexOf("loadPublished<HeroPayload>(HERO_MODULE"), "homepage: slides are checked before the Hero Section");
  const preview = read("src/app/admin/preview/hero/page.tsx");
  assert.match(preview, /heroSlidesOverridingHero\(slideEntries, new Date\(\)\)/, "Hero preview checks for overriding slides");
  assert.match(preview, /if \(overridden && version === "live"\) \{\s*\/\/[^\n]*\n\s*body = <HeroSection \/>;/, "live view renders the real homepage hero");
  assert.match(preview, /data-hero-overridden/, "override warning is shown");
  console.log("   ✓ slides take precedence; preview warns and shows what the homepage shows");
}

console.log("All hero sizing and benefits tests passed.");
