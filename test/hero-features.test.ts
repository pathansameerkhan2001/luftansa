import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { heroBoxAspect, heroPhoneBoxAspect, MAX_SIDE_CROP, MIN_BOX_ASPECT, PHONE_MAX_SIDE_CROP } from "@/components/hero/hero-sizing";

const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");

console.log("--- Testing hero sizing and the benefits row ---");

console.log("1. Hero box: taller, sides trimmed at most 25%, never top/bottom...");
{
  assert.equal(MAX_SIDE_CROP, 0.25);
  assert.equal(MIN_BOX_ASPECT, 1.25);
  // The live banner (2.667:1): box 2:1, i.e. 33% taller; 12.5% trimmed per side at a centred focal point.
  const live = 1200 / 450;
  assert.equal(+heroBoxAspect(live).toFixed(3), 2);
  assert.equal(Math.round((375 / heroBoxAspect(live)) * 10) / 10, 187.5, "375px phone: 187.5px (was 140.6px)");
  for (const a of [0.56, 0.8, 1, 1.25, 1.5, 1.78, 2, 2.667, 3.5, 5]) {
    const t = heroBoxAspect(a);
    assert.ok(t <= a + 1e-9, `${a}: box never wider than the image (no top/bottom crop)`);
    assert.ok(t >= a * (1 - MAX_SIDE_CROP) - 1e-9, `${a}: at most 25% of the width trimmed`);
    assert.ok(t >= Math.min(a, MIN_BOX_ASPECT) - 1e-9, `${a}: never narrower than 1.25:1 unless the image itself is`);
  }
  assert.equal(heroBoxAspect(0.8), 0.8, "portrait mobile banner: shown whole");
  assert.equal(heroBoxAspect(1), 1, "square: shown whole");
  assert.equal(heroBoxAspect(1.6), 1.25, "16:10 → 1.25:1 (22% trimmed)");
  console.log("   ✓ 2.67:1 banner → 2:1 box (+33%); ≤25% side trim; no vertical crop; portrait/square untouched");
}

console.log("1b. Phone hero box: moderately taller, sides trimmed at most 35%...");
{
  assert.equal(PHONE_MAX_SIDE_CROP, 0.35);
  const live = 1200 / 450;
  assert.equal(Math.round((375 / heroPhoneBoxAspect(live)) * 10) / 10, 216.3, "375px phone: 216.3px (was 187.5px)");
  for (const a of [0.56, 0.8, 1, 1.25, 1.5, 1.78, 2, 2.667, 3.5, 5]) {
    const t = heroPhoneBoxAspect(a);
    assert.ok(t <= heroBoxAspect(a) + 1e-9, `${a}: phone box never shorter than the tablet/desktop box`);
    assert.ok(t <= a + 1e-9, `${a}: no top/bottom crop`);
    assert.ok(t >= a * (1 - PHONE_MAX_SIDE_CROP) - 1e-9, `${a}: at most 35% of the width trimmed`);
    assert.ok(t >= Math.min(a, MIN_BOX_ASPECT) - 1e-9, `${a}: never narrower than 1.25:1 unless the image itself is`);
  }
  assert.equal(heroPhoneBoxAspect(0.8), 0.8, "portrait mobile banner: shown whole");
  console.log("   ✓ 2.67:1 banner → 1.73:1 phone box; ≤35% side trim; portrait untouched");
}

console.log("2. Hero wiring...");
{
  const banner = read("src/components/hero/HeroBanner.tsx");
  assert.match(banner, /h-\[calc\(100cqw\/var\(--hero-tp\)\)\] sm:h-\[calc\(100cqw\/var\(--hero-t\)\)\]/, "height reserved by CSS from the box ratio, taller on phones (no layout shift)");
  assert.match(banner, /lg:h-\[max\(calc\(100cqw\/var\(--hero-a\)\),min\(calc\(106cqw\/var\(--hero-t\)\),calc\(100svh-9\.25rem\),1040px\)\)\]/, "large screens: 6% taller, capped by the first screen below the header, never below the image's own height");
  assert.match(banner, /className=\{`\$\{whole \? "object-contain" : "object-cover"\} \$\{positionClass\}`\}/, "fills the box around the admin focal point (dedicated mobile image: contained)");
  assert.match(banner, /"--hero-tp": \(whole \? aspect : heroPhoneBoxAspect\(aspect\)\)/, "dedicated mobile image: shown whole at its own shape (no side trim)");
  assert.match(banner, /hideOn="wider" priority=\{priority\} whole \/>/, "the separate mobile image is the whole one");
  assert.match(read("src/components/hero/HeroSection.tsx"), /mobile: first\.mobile\.image \? phoneAspect : heroPhoneBoxAspect\(phoneAspect\)/, "slides: dedicated mobile image shown whole");
  assert.match(banner, /\$\{whole \? "object-contain" : "object-cover"\}/, "dedicated mobile image: object-fit contain (never cropped)");
  assert.match(read("src/components/hero/HeroSlides.tsx"), /hideOn === "wider" \? "object-contain" : "object-cover"/, "slides: dedicated mobile images contained");
  assert.match(banner, /if \(aspects\.desktop && mobileAspect\)/, "unknown image shape: today's whole-banner rendering");
  assert.match(banner, /<HeroVideo /, "video kept");
  const section = read("src/components/hero/HeroSection.tsx");
  assert.match(section, /getImageAspect\(desktopKey\)/);
  assert.match(section, /const rendered = await renderHeroPayload/);
  assert.equal(read("src/app/admin/preview/hero/page.tsx").split("await renderHeroPayload(").length - 1, 2, "admin preview shows the same sizing");
  const aspect = read("src/lib/media/image-aspect.ts");
  assert.match(aspect, /\{ start: 0, end: HEADER_BYTES - 1 \}/, "reads only the image header first");
  assert.match(aspect, /orientation \?\? 1\) >= 5/, "EXIF rotation respected (as the /media resizer does)");
  console.log("   ✓ CSS-reserved height, viewport cap, focal point, fallback, video, preview, header-only read");
}

console.log("3. Benefits: one horizontal row, swipeable below lg...");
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

console.log("All hero sizing and benefits tests passed.");
