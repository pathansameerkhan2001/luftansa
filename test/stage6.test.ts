/**
 * Stage 6: header logo, looping announcement ticker, notes carousel autoplay
 * and Hero Slides (several homepage hero slides managed in the admin, on the
 * existing CMS and Media Library).
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { DynamoDBDocumentClient } from "@aws-sdk/lib-dynamodb";
import { InMemoryDynamoClient } from "@/../test/helpers/in-memory-dynamo";
import { ADMIN_NAV_GROUPS } from "@/components/admin/admin-nav";
import { tickerRepeats } from "@/components/header/ticker";
import { heroPayloadSchema } from "@/lib/cms/modules/hero";
import {
  HERO_SETTINGS_DEFAULT, HERO_SETTINGS_MODULE, HERO_SLIDES_MODULE, heroSettingsPayloadSchema, heroSlidePayloadSchema, MAX_HERO_SLIDES, resolveHeroSettings, resolveHeroSlides,
} from "@/lib/cms/modules/hero-slides";
import { CMS_MODULES, getCmsModule } from "@/lib/cms/registry";
import { resolvePublished, selectPublished } from "@/lib/cms/published";
import { createEntry, deleteEntry, listEntries, publishEntry, reorderEntries, unpublishEntry } from "@/lib/cms/service";
import { AuditService } from "@/lib/db/audit";
import { Repository, ValidationError } from "@/lib/db/repository";
import { findUsage } from "@/lib/media/library";
import { checkUpload } from "@/lib/media/upload-rules";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (p: string) => readFileSync(path.join(ROOT, p), "utf8");

const IMG = (n: string) => `hero/2026-12/${n}.webp`;
const slide = (n: string, extra: Record<string, unknown> = {}) => ({
  desktop: { image: { key: IMG(`${n}-desktop`), alt: `Slide ${n}` } },
  mobile: {},
  ...extra,
});
const toUrl = (key: string) => `/media/${key}`;

console.log("--- Stage 6: logo, ticker, notes autoplay, Hero Slides ---");

console.log("1. Header logo: moderately larger, centred two-line brand lockup inside the fixed header row...");
{
  const logo = read("src/components/header/BrandLogo.tsx");
  assert.match(logo, /className="relative block h-\[54px\] shrink-0 overflow-hidden min-\[375px\]:h-\[58px\] min-\[400px\]:h-\[64px\] sm:h-\[72px\] lg:h-\[98px\] xl:h-\[104px\]"/, "54 / 58 / 64 / 72 / 98 / 104px (moderately enlarged)");
  assert.match(logo, /sizes="\(min-width: 1024px\) 150px, 100px"/, "image sizes follow the larger frame");
  assert.match(read("src/components/header/SiteHeader.tsx"), /h-\[74px\] [^"]*min-\[375px\]:h-\[78px\] [^"]*min-\[400px\]:h-\[84px\] sm:h-\[92px\] [^"]*lg:h-\[120px\] [^"]*xl:h-\[126px\]/, "fixed header row height (74 / 78 / 84 / 92 / 120 / 126px)");
  assert.match(logo, /items-center text-center/, "Fragrances horizontally centred directly beneath Luftansa");
  console.log("   ✓ 54/58/64/72/98/104px logo in the fixed 74/78/84/92/120/126px row");
}

console.log("2. Announcement ticker: seamless, accessible, light...");
{
  // Repeats: just enough for one half to cover the visible strip (no gap), never more.
  assert.equal(tickerRepeats(800, 1440), 2, "800px group on a 1440px bar: 2 per half");
  assert.equal(tickerRepeats(800, 375), 1, "phone: the group alone covers the bar");
  assert.equal(tickerRepeats(120, 2560), 12, "capped at 12");
  assert.equal(tickerRepeats(0, 1440), 1, "unmeasured or hidden: 1");
  assert.equal(tickerRepeats(800, 0), 1);
  for (const [g, v] of [[700, 1440], [333, 1024], [910, 1920]]) assert.ok(tickerRepeats(g, v) * g >= v, `half covers the bar (${g}/${v})`);
  const ticker = read("src/components/header/AnnouncementTicker.tsx");
  assert.match(ticker, /\{\[0, 1\]\.map\(\(copy\) =>/, "two identical halves");
  assert.match(ticker, /aria-hidden=\{copy === 1 \? true : undefined\}/, "second half hidden from assistive tech");
  assert.match(ticker, /focusable=\{primary\}/, "only the first set of links is focusable");
  assert.match(ticker, /anim\.currentTime =/, "a focused link is brought into view");
  assert.match(ticker, /new IntersectionObserver/, "paused while scrolled out of view");
  assert.match(ticker, /useState\(1\)/, "server renders one group per half (light header DOM)");
  assert.match(ticker, /data-ready=\{duration \? "" : undefined\}/, "motion starts once the loop is sized");
  assert.match(ticker, /relative flex h-9 items-center motion-reduce:h-auto/, "fixed one-line height while moving (no layout shift)");
  assert.ok(!/data-ticker-static/.test(ticker), "no duplicate static list: reduced motion reuses the first set");
  console.log("   ✓ seamless halves, measured repeats, single focus set, pauses, reduced-motion static set");
}

console.log("3. Notes carousel autoplay is opt-in...");
{
  const notes = read("src/components/notes/ExploreByNotes.tsx");
  assert.match(notes, /driftSpeed=\{NOTES_DRIFT_SPEED\}/);
  const loop = read("src/components/collection/LoopCarousel.tsx");
  assert.match(loop, /export function LoopCarousel\(\{ label, children, slideClassName, controlNoun = "items", driftSpeed \}/, "off unless a carousel passes driftSpeed");
  assert.match(loop, /threshold: 0\.25/, "runs only while in view");
  console.log("   ✓ autoplay only for the notes carousel");
}

console.log("4. Hero Slides module: same fields as the Hero Section, settings validated...");
{
  // One slide = the Hero Section's fields and rules, plus an optional height override (compared by behaviour: the test loader may load modules twice).
  assert.deepEqual(Object.keys(heroSlidePayloadSchema.shape), [...Object.keys(heroPayloadSchema.shape), "height"]);
  assert.match(read("src/lib/cms/modules/hero-slides.ts"), /export const heroSlidePayloadSchema = heroPayloadSchema\.extend\(\{ height: heroHeightSchema\.optional\(\) \}\);/);
  assert.ok(getCmsModule(HERO_SLIDES_MODULE.id) && getCmsModule(HERO_SETTINGS_MODULE.id), "registered: admin API and Media Library usage checks");
  assert.deepEqual([getCmsModule("hero-slides")?.kind, getCmsModule("hero-slides")?.maxEntries, getCmsModule("hero-settings")?.kind], ["list", MAX_HERO_SLIDES, "singleton"]);
  // Media: keys from the allow-listed library folders, of the right kind, only.
  assert.ok(heroSlidePayloadSchema.safeParse(slide("a", { desktop: { image: { key: IMG("a"), alt: "A" }, video: { key: "hero/2026-12/a.mp4" } }, mobile: { video: { key: "hero/2026-12/a-m.webm" } } })).success);
  for (const [label, bad] of [
    ["video as image", slide("b", { desktop: { image: { key: "hero/2026-12/b.mp4", alt: "B" } } })],
    ["image as video", slide("c", { desktop: { image: { key: IMG("c"), alt: "C" }, video: { key: IMG("c2") } } })],
    ["outside the library", slide("d", { desktop: { image: { key: "../secrets/x.jpg", alt: "D" } } })],
    ["missing alt", slide("e", { desktop: { image: { key: IMG("e"), alt: " " } } })],
    ["unsafe link", slide("f", { cta: { label: "Go", href: "javascript:alert(1)" } })],
    ["unknown field", slide("g", { autoplay: true })],
  ] as const) {
    assert.ok(!heroSlidePayloadSchema.safeParse(bad).success, label);
  }
  // Settings.
  assert.ok(heroSettingsPayloadSchema.safeParse(HERO_SETTINGS_DEFAULT).success);
  assert.deepEqual(HERO_SETTINGS_DEFAULT, { autoplay: true, intervalSeconds: 7, transition: "fade" });
  for (const bad of [{ ...HERO_SETTINGS_DEFAULT, intervalSeconds: 3 }, { ...HERO_SETTINGS_DEFAULT, intervalSeconds: 16 }, { ...HERO_SETTINGS_DEFAULT, intervalSeconds: 6.5 }, { ...HERO_SETTINGS_DEFAULT, transition: "zoom" }, { ...HERO_SETTINGS_DEFAULT, extra: 1 }]) {
    assert.ok(!heroSettingsPayloadSchema.safeParse(bad).success, JSON.stringify(bad));
  }
  assert.deepEqual(resolveHeroSettings([]), HERO_SETTINGS_DEFAULT, "never published → defaults");
  assert.deepEqual(resolveHeroSettings([{ payload: { autoplay: true, intervalSeconds: 99, transition: "fade" } }]), HERO_SETTINGS_DEFAULT, "invalid stored → defaults");
  assert.equal(resolveHeroSettings([{ payload: { autoplay: false, intervalSeconds: 10, transition: "slide" } }]).transition, "slide");
  // Rendering: invalid stored slides are skipped, never shown half-broken; phones never get the desktop video.
  const views = resolveHeroSlides(
    [
      { id: "a", payload: slide("a", { desktop: { image: { key: IMG("a"), alt: "A" }, video: { key: "hero/2026-12/a.mp4" } }, heading: "Defines you" }) },
      { id: "broken", payload: { desktop: {} } },
      { id: "b", payload: slide("b", { mobile: { image: { key: IMG("b-m"), alt: "B on a phone" } } }) },
    ],
    toUrl,
  );
  assert.deepEqual(views.map((v) => v.id), ["a", "b"]);
  assert.equal(views[0].desktop.videoSrc, "/media/hero/2026-12/a.mp4");
  assert.equal(views[0].mobile.videoSrc, undefined, "no desktop video on phones");
  assert.equal(views[1].mobile.imageSrc, "/media/hero/2026-12/b-m.webp");
  console.log("   ✓ schema shared with the Hero Section, settings bounds, invalid content skipped");
}

console.log("5. Hero Slides workflow: add, activate, deactivate, reorder, limit, media protection...");
await (async () => {
  const repo = new Repository(new InMemoryDynamoClient() as unknown as DynamoDBDocumentClient, "luftansa-test");
  const ctx = { repo, audit: new AuditService(repo), actorEmail: "admin@luftansa.local" };
  const now = new Date();

  assert.equal(resolvePublished(await listEntries(repo, HERO_SLIDES_MODULE), [], now).source, "fallback", "no slides yet → the single Hero Section stays");
  const a = await createEntry(ctx, HERO_SLIDES_MODULE, { draft: slide("a") });
  const b = await createEntry(ctx, HERO_SLIDES_MODULE, { draft: slide("b") });
  await assert.rejects(() => createEntry(ctx, HERO_SLIDES_MODULE, { draft: { desktop: { image: { key: "x.exe", alt: "x" } }, mobile: {} } }), (e: unknown) => e instanceof ValidationError, "server validates slides");
  assert.deepEqual(selectPublished(await listEntries(repo, HERO_SLIDES_MODULE), now), [], "drafts are never shown");

  const pa = await publishEntry(ctx, HERO_SLIDES_MODULE, a.id, a.version);
  const pb = await publishEntry(ctx, HERO_SLIDES_MODULE, b.id, b.version);
  assert.deepEqual(selectPublished(await listEntries(repo, HERO_SLIDES_MODULE), now).map((i) => i.id), [a.id, b.id], "active slides, in order");

  const [ea, eb] = [pa, pb];
  await reorderEntries(ctx, HERO_SLIDES_MODULE, [{ id: eb.id, version: eb.version }, { id: ea.id, version: ea.version }]);
  assert.deepEqual(selectPublished(await listEntries(repo, HERO_SLIDES_MODULE), now).map((i) => i.id), [b.id, a.id], "reordered");

  const current = (await listEntries(repo, HERO_SLIDES_MODULE)).find((e) => e.id === a.id)!;
  await unpublishEntry(ctx, HERO_SLIDES_MODULE, a.id, current.version);
  const result = resolvePublished(await listEntries(repo, HERO_SLIDES_MODULE), [], now);
  assert.deepEqual(result.items.map((i) => i.id), [b.id], "deactivated slide hidden; the storefront shows only active slides");

  // The Media Library protects files a slide uses (draft or published).
  assert.equal((await findUsage(repo, IMG("a-desktop"), CMS_MODULES)).length, 1, "an inactive slide's image is still protected");
  assert.ok((await findUsage(repo, IMG("b-desktop"), CMS_MODULES)).length >= 1);

  // Limit.
  for (let i = (await listEntries(repo, HERO_SLIDES_MODULE)).length; i < MAX_HERO_SLIDES; i++) await createEntry(ctx, HERO_SLIDES_MODULE, { draft: slide(`n${i}`) });
  await assert.rejects(() => createEntry(ctx, HERO_SLIDES_MODULE, { draft: slide("over") }), (e: unknown) => e instanceof ValidationError, `at most ${MAX_HERO_SLIDES} slides`);

  // Delete removes the slide, never the file record.
  const del = (await listEntries(repo, HERO_SLIDES_MODULE)).find((e) => e.id === a.id)!;
  await deleteEntry(ctx, HERO_SLIDES_MODULE, a.id, del.version);
  assert.deepEqual(await findUsage(repo, IMG("a-desktop"), CMS_MODULES), [], "deleted slide no longer uses the image");
  console.log("   ✓ draft → active → reorder → inactive → delete; 8-slide limit; media protected while used");
})();

console.log("6. Uploads: existing server checks (type, contents, size)...");
{
  const mp4 = new Uint8Array([0, 0, 0, 0x18, 0x66, 0x74, 0x79, 0x70]);
  assert.deepEqual(checkUpload({ type: "video/mp4", size: 1024 }, mp4), { ok: true, kind: "video" });
  assert.equal(checkUpload({ type: "video/quicktime", size: 1024 }, mp4).ok, false, "type allow-list");
  assert.equal(checkUpload({ type: "video/mp4", size: 1024 }, new Uint8Array([0x3c, 0x73, 0x63, 0x72, 0, 0, 0, 0])).ok, false, "contents must match the type");
  assert.equal(checkUpload({ type: "video/mp4", size: 50 * 1048576 }, mp4).ok, false, "size limit");
  // The slide editor's media fields are the shared hero sections (HeroFormSections.tsx).
  const manager = read("src/components/admin/hero/HeroSlidesManager.tsx") + read("src/components/admin/hero/HeroFormSections.tsx");
  assert.match(manager, /<HeroImagesSection/, "slides use the shared hero image fields");
  assert.match(manager, /<MediaField[\s\S]*folder="hero"/, "uploads go through the Media Library");
  assert.doesNotMatch(manager, /@aws-sdk|S3Client|AWS_|secret/i, "no storage access or credentials in the browser");
  console.log("   ✓ reuses the Media Library upload checks; nothing privileged in the browser");
}

console.log("7. Storefront: precedence, loading, accessibility...");
{
  const section = read("src/components/hero/HeroSection.tsx");
  assert.match(section, /loadPublished\(HERO_SLIDES_MODULE, \[\]\), loadPublished\(HERO_SETTINGS_MODULE, \[\]\)/);
  assert.match(section, /if \(slides\.source === "cms" && slides\.items\.length > 0\)[\s\S]*if \(rendered\) return rendered;[\s\S]*loadPublished<HeroPayload>\(HERO_MODULE, \[\]\)/, "active slides first, else the single Hero Section as before");
  assert.match(section, /if \(valid\.length === 1\) return renderHeroPayload/, "one slide renders exactly like the Hero Section");
  // Slides with or without text share the Hero Section's box: the admin's heights (hero-features.test.ts).
  assert.match(read("src/components/hero/HeroSlides.tsx"), /\[container-type:size\] \$\{HERO_BOX_HEIGHT\}/, "same box as the Hero Section");
  assert.match(read("src/components/hero/HeroBanner.tsx"), /\[container-type:size\] \$\{HERO_BOX_HEIGHT\}/, "Hero Section: the same box, with or without text");
  assert.match(section, /import \{ HeroSlidesLazy as HeroSlides \} from "\.\/HeroSlidesLazy"/, "slideshow rendered through the code-split wrapper");
  assert.ok(!/import \{ HeroSlides[ ,]/.test(section), "no static import of the slideshow");
  const lazy = read("src/components/hero/HeroSlidesLazy.tsx");
  assert.match(lazy, /^"use client";/, "client-side dynamic import (splits the chunk)");
  assert.match(lazy, /dynamic\(\(\) => import\("\.\/HeroSlides"\)/, "slideshow code is downloaded only when slides render");
  assert.ok(!/ssr: false/.test(lazy), "still server-rendered (first slide and LCP unchanged)");
  assert.match(section, /heroImg\(view\.desktop\.imageSrc, view\.desktop\.alt, i === 0[,)]/, "only the first slide's image has priority (Stage 7: plus where it is shown)");

  const slides = read("src/components/hero/HeroSlides.tsx");
  assert.match(slides, /const render = i === 0 \|\| warm;/, "other slides' media wait until the page has loaded");
  assert.match(slides, /requestIdleCallback\(start/, "warm-up when idle");
  assert.match(slides, /aria-hidden=\{isActive \? undefined : true\}\s*inert=\{!isActive\}/, "hidden slides are not read or focusable");
  assert.match(slides, /aria-roledescription="carousel"/);
  assert.match(slides, /aria-live=\{running \? "off" : "polite"\}/, "changes announced only when not autoplaying");
  assert.match(slides, /const playing = autoplay && count > 1 && !reduced;/, "no autoplay with reduced motion");
  assert.match(slides, /const running = playing && !hovering && !focusWithin && inView && pageVisible;/, "pauses on hover, focus, off-screen, hidden tab");
  assert.doesNotMatch(slides, /Pause hero slideshow|data-hero-toggle/, "no visible Pause button");
  // Design: Previous/Next buttons at the left, vertically centred, only with two or more slides; no pagination.
  assert.match(slides, /const hasControls = count > 1;/, "buttons only when there is somewhere to go");
  assert.match(slides, /absolute top-1\/2 left-3 z-20 flex -translate-y-1\/2 flex-col[^"]*" data-hero-controls/, "stacked at the left edge, vertically centred");
  assert.match(slides, /onClick=\{\(\) => step\(-1\)\} aria-label="Previous slide"[\s\S]*onClick=\{\(\) => step\(1\)\} aria-label="Next slide"/, "Previous and Next step through the slides (wrapping)");
  assert.doesNotMatch(slides, /Show slide|data-hero-dots|ChevronLeft|ChevronRight/, "no pagination");
  assert.match(slides, /onFocus=\{\(e\) => setFocusWithin\(\(e\.target as HTMLElement\)\.matches\(":focus-visible"\)\)\}/, "a clicked button never pauses autoplay for good: only keyboard focus does");
  assert.match(slides, /hasControls \? "pr-5 pl-16 sm:pr-8 sm:pl-24 lg:pr-10 min-\[1440px\]:pl-10" : "px-5 sm:px-8 lg:px-10"/, "slide text keeps clear of the buttons"); 
  assert.match(slides, /onPointerUp=\{onPointerUp\}/, "swipe still changes slides on touch screens");
  assert.match(slides, /e\.key === "ArrowRight" \|\| e\.key === "ArrowLeft"/, "arrow keys still change slides");
  assert.match(slides, /touch-pan-y/, "vertical scrolling stays native; horizontal swipe changes slides");
  assert.match(slides, /render && \(isActive \|\| isLeaving \|\| isNext\) && \(slide\.desktop\.videoSrc \|\| slide\.mobile\.videoSrc\)/, "the shown, leaving and next slides' videos are mounted (the next one loads ahead)");
  assert.match(slides, /active=\{isActive\}/, "only the shown slide's video plays");
  assert.match(slides, /\(max-width: \$\{phoneMaxWidth\}px\)/, "art direction: phones download only their own image");
  console.log("   ✓ slides before the single hero, LCP protected, Previous/Next buttons (swipe and keys kept), reduced motion");
}

console.log("8. Admin: page, navigation, preview...");
{
  const website = ADMIN_NAV_GROUPS.find((g) => g.label === "Website");
  assert.ok(website?.items.some((i) => i.href === "/admin/hero-slides"), "Website → Hero Slides");
  assert.ok(website?.items.some((i) => i.href === "/admin/hero"), "Hero Section kept");
  assert.match(read("src/app/admin/(protected)/hero-slides/page.tsx"), /await requireAdminPage\(\);/);
  const preview = read("src/app/admin/preview/hero-slides/page.tsx");
  assert.match(preview, /await requireAdminPage\(\);/);
  assert.match(preview, /robots: \{ index: false, follow: false \}/);
  assert.match(preview, /export const dynamic = "force-dynamic";/);
  console.log("   ✓ admin-only manager and preview; the Hero Section editor is unchanged");
}

console.log("✓ Stage 6 tests passed");
