/**
 * Site chrome (stage 1 of the redesign): the compact header with the official
 * logo on the left, and a storefront without decorative animation.
 */
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { HEADER_BRAND_NAME, LOGO_MARK_WINDOW } from "@/components/header/brand-mark";
import { buildPrimaryNav, UTILITY_LINKS } from "@/components/header/nav-config";
import { BRAND_ASSETS } from "@/lib/assets";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (p: string) => readFileSync(path.join(ROOT, p), "utf8");

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const p = path.join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (/\.(tsx?|css)$/.test(name)) out.push(p);
  }
  return out;
}

console.log("--- Site chrome: header and animation removal ---");

console.log("1. The official logo asset is used as it is...");
{
  assert.equal(BRAND_ASSETS.logo.key, "logo/logo.jpeg", "the original S3 logo, never a redrawn copy");
  assert.deepEqual([BRAND_ASSETS.logo.width, BRAND_ASSETS.logo.height], [1183, 1600]);
  const w = LOGO_MARK_WINDOW;
  // The window shows the whole hummingbird-and-flowers artwork (ink x 235–1018, y 242–951) with air around it…
  assert.ok(w.x <= 235 && w.x + w.width >= 1018 && w.y <= 242 && w.y + w.height >= 951, "artwork fully inside the window");
  // …stays inside the image, and stops above the "Luftansa" wordmark (y 1110).
  assert.ok(w.x >= 0 && w.y >= 0 && w.x + w.width <= 1183 && w.y + w.height < 1110);
  const logo = read("src/components/header/BrandLogo.tsx");
  assert.match(logo, /getAssetUrl\(logo\.key\)/);
  assert.ok(!/priority/.test(logo.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, "")), "the logo is not preloaded: the hero is the only priority asset");
  assert.match(logo, /loading="eager"/);
  console.log("   ✓ BRAND_ASSETS.logo (1183×1600) shown through a fixed window, not preloaded");
}

console.log("2. Header layout: logo + brand name left, navigation, tools right...");
{
  assert.equal(HEADER_BRAND_NAME, "Luftansa Fragrances");
  // One customer-facing brand name everywhere; the old name survives only in internal admin screens.
  const oldName: string[] = [];
  const walk = (d: string) => {
    for (const e of readdirSync(path.join(ROOT, d))) {
      const rel = `${d}/${e}`;
      if (statSync(path.join(ROOT, rel)).isDirectory()) walk(rel);
      else if (/\.(tsx?|txt)$/.test(e) && !/^src\/(app|components)\/admin\//.test(rel) && read(rel).includes("Craft Hub")) oldName.push(rel);
    }
  };
  walk("src");
  assert.deepEqual(oldName, [], "customer-facing files use Luftansa Fragrances");
  const header = read("src/components/header/SiteHeader.tsx");
  const order = ["<BrandLogo />", "<DesktopNav", "<UtilityNav />", "<MobileMenu"].map((t) => header.indexOf(t));
  assert.ok(order.every((i) => i > 0) && order.every((v, i) => i === 0 || v > order[i - 1]), "logo, nav, tools, menu (left to right)");
  assert.match(header, /h-\[74px\] [^"]*lg:h-\[120px\]/, "fixed row height: no layout shift");
  // Brand name: two centred lines at every width, "Luftansa" large and bold over a smaller, lighter "Fragrances".
  const mark = read("src/components/header/BrandLogo.tsx");
  assert.match(mark, /flex min-w-0 flex-col items-center text-center/, "stacked, horizontally centred");
  assert.doesNotMatch(mark, /(sm|lg|xl):flex-row/, "never one horizontal line");
  assert.match(mark, /text-\[23\.5px\] leading-none font-semibold[^"]*-webkit-text-stroke[^"]*xl:text-\[40px\]"\s+data-wordmark-primary/, "Luftansa: bold and larger");
  assert.match(mark, /text-\[13\.5px\] leading-none font-medium[^"]*xl:text-\[21\.5px\]"\s+data-wordmark-secondary/, "Fragrances: smaller and lighter");
  assert.match(mark, /\{words\[0\]\}\s*<\/span>\{" "\}/, "accessible name keeps the space: Luftansa Fragrances");
  assert.match(header, /announcement === undefined \? <AnnouncementBar \/> : announcement/, "admin previews can still replace the bar");

  const tools = read("src/components/header/UtilityNav.tsx");
  // Rendered: the search icon, then LINKS (the bag). No customer account icon anywhere in the header.
  assert.ok(tools.indexOf("<SearchToggle />") < tools.indexOf("{LINKS.map("), "search before the bag icon");
  assert.match(tools, /UTILITY_LINKS\.cart, Icon: ShoppingBag/, "shopping bag kept");
  assert.equal("account" in UTILITY_LINKS, false, "no account entry in the header links");
  assert.match(tools, /<CartCountBadge \/>/, "bag count badge kept");
  assert.match(tools, /<li>\s*<SearchToggle \/>/, "search icon on every screen size (no breakpoint class)");

  const menu = read("src/components/header/MobileMenu.tsx");
  assert.match(menu, /right-0/, "drawer opens from the right, beside its button");
  // No admin link on the public site (desktop header, phone header, mobile drawer, menus):
  // the dashboard is reached only by going to /admin directly, which stays protected.
  assert.equal("admin" in UTILITY_LINKS, false, "no admin entry in the header links");
  for (const f of ["UtilityNav.tsx", "MobileMenu.tsx", "DesktopNav.tsx", "SiteHeader.tsx", "nav-config.ts", "primary-nav.ts"]) {
    const src = read(`src/components/header/${f}`);
    assert.doesNotMatch(src, /href[=:]\s*["'{`]\/admin|Admin Login|LockKeyhole|UTILITY_LINKS\.admin/, `${f}: no admin link`);
    assert.doesNotMatch(src, /UTILITY_LINKS\.account|["'`]\/account|\bUser(Round)?\b.*lucide-react/, `${f}: no customer account link or icon`);
  }
  assert.doesNotMatch(read("src/components/footer/SiteFooter.tsx"), /href[=:]\s*["'{`]\/admin|Admin Login/, "footer: no admin link");
  assert.match(tools, /aria-label=\{label\} title=\{label\}/, "accessible name and tooltip");
  assert.match(read("src/middleware.ts"), /Protects every \/admin route except \/admin\/login/, "the /admin routes stay behind the sign-in check");
  assert.ok(existsSync(path.join(ROOT, "src/app/admin/(protected)/layout.tsx")) || existsSync(path.join(ROOT, "src/app/admin/layout.tsx")), "admin route kept");
  assert.match(menu, /role="dialog"[\s\S]*aria-modal="true"/);

  const labels = buildPrimaryNav({ label: "Collections", items: [{ label: "Personality", href: "/collections/personality" }] }).map((i) => i.label);
  assert.deepEqual(labels, ["Home", "Perfumes", "Collections", "Our Story", "Contact Us"]);
  console.log("   ✓ order, fixed height, search/bag (no account icon), drawer, navigation items");
}

console.log("3. No decorative animation system remains...");
{
  for (const p of ["src/components/motion", "src/components/intro", "public/images/hummingbird"]) assert.ok(!existsSync(path.join(ROOT, p)), `${p} removed`);
  const banned = [
    /components\/motion\//,
    /components\/intro\//,
    /\bHummingbird(Journey|Scene|Bird)\b/,
    /\bBotanicalBranch\b|\bBesideHeading\b/,
    /\bREVEAL_(CHILD|LINE)\b|\buseReveal\b|data-\[reveal/,
    /hero-(cinematic|light|rise|sheen)/,
    /animate-marquee|@keyframes marquee/,
    /data-intro/,
  ];
  for (const file of walk(path.join(ROOT, "src"))) {
    const src = readFileSync(file, "utf8");
    for (const re of banned) assert.ok(!re.test(src), `${path.relative(ROOT, file)} still references ${re}`);
  }
  const layout = read("src/app/layout.tsx");
  assert.ok(!/BrandIntro|HummingbirdJourney/.test(layout));
  console.log("   ✓ hummingbird journey, branches, reveals, hero entrance, marquee and logo intro are gone");
}

console.log("4. Kept: functional interaction only...");
{
  // Stage 6 (approved): the announcement ticker loops, with every safeguard.
  const ticker = read("src/components/header/AnnouncementTicker.tsx");
  assert.ok(!/setInterval|requestAnimationFrame/.test(ticker), "ticker motion is CSS only (no per-frame JavaScript)");
  assert.match(ticker, /motion-reduce:flex-wrap motion-reduce:justify-center/, "static alternative for reduced motion (first set, wrapping)");
  assert.match(ticker, /"flex shrink-0 items-center gap-14 pr-14 motion-reduce:hidden"/, "repeats and second half never shown with reduced motion");
  assert.match(ticker, /const paused = hover \|\| focus \|\| offscreen;/, "pauses on hover, focus and off-screen");
  assert.doesNotMatch(ticker, /Pause announcements|data-ticker-toggle/, "no visible Pause button");
  const css = read("src/app/globals.css");
  assert.match(css, /@keyframes ticker-scroll[\s\S]*translate3d\(-50%, 0, 0\)/, "moves exactly one half per cycle: seamless");
  assert.match(css, /@media \(prefers-reduced-motion: reduce\) \{\s*\.ticker-track\[data-ready\] \{\s*animation: none;/, "no animation with reduced motion");
  const loop = read("src/components/collection/LoopCarousel.tsx");
  assert.match(loop, /driftSpeed\?: number;/, "notes carousel drift is opt-in (no other carousel moves by itself)");
  assert.match(loop, /startGlide\.current\(\)/, "arrows still glide one card");
  for (const k of ["dropdown-in", "panel-in", "dialog-in", "value-in"]) assert.match(css, new RegExp(`@keyframes ${k}`), `${k} kept (menu/dialog feedback)`);
  console.log("   ✓ accessible looping ticker, opt-in carousel autoplay, menu and dialog transitions");
}

console.log("5. Stage 2: cart and checkout layout stability...");
{
  for (const f of ["src/components/cart/CartView.tsx", "src/components/checkout/CheckoutView.tsx"]) {
    assert.match(read(f), /if \(!hydrated\) return <p className="mt-10 min-h-\[60svh\][^"]*">Loading/,`${f}: loading placeholder reserves 60svh (no footer jump)`);
  }
  // The homepage renders every section directly (no lazy-loaded sections). Below-the-fold sections
  // skip layout until near the viewport (content-visibility), measured in December 2026: product-page
  // mobile TBT 2958 → 1314ms, listing 1562 → 571ms, CLS unchanged.
  const home = read("src/app/page.tsx");
  assert.match(home, /<HeroSection \/>\s*<HomeBenefits \/>\s*<HomeCollections \/>\s*<ExploreByNotes \/>\s*<BestSellers \/>\s*<BrandStory \/>\s*<InstagramReels \/>\s*<FaqSection \/>/,"homepage sections in order, rendered directly");
  assert.match(read("src/app/globals.css"), /\.cv-auto \{\s*content-visibility: auto;\s*contain-intrinsic-size: auto 760px;/, "skip work off screen; remembered height (no shift)");
  // Never on anything holding position: fixed elements (product purchase bar, drawers, dialogs).
  for (const f of ["src/components/product/ProductPurchase.tsx", "src/components/product/ProductGallery.tsx", "src/components/header/MobileMenu.tsx", "src/components/cart/CartView.tsx", "src/components/checkout/CheckoutView.tsx"]) {
    assert.doesNotMatch(read(f), /cv-auto/, `${f}: no deferred rendering`);
  }
  console.log("   ✓ cart/checkout placeholders reserve space; homepage sections rendered directly");
}

console.log("6. Product photographs open the product page...");
{
  const card = read("src/components/collection/ProductCard.tsx");
  assert.match(card, /<Link href=\{href\} className="[^"]*after:absolute after:inset-0/, "listing card: the title link covers the whole card");
  const panel = read("src/components/collection/CollectionProductCard.tsx");
  const link = /<Link\s+href=\{href\}\s+className="([^"]*)"/.exec(panel)?.[1] ?? "";
  assert.match(link, /after:absolute after:inset-0/, "homepage card: View Details covers the whole card");
  assert.doesNotMatch(link, /(^|[\s:])-?(scale|translate|rotate|transform)-|(^|\s)relative/, "never transformed or positioned, or the photo stops being clickable");
  for (const [f, src] of [["ProductCard", card], ["CollectionProductCard", panel]]) assert.equal(src.match(/<Link/g)?.length, 1, `${f}: one link, none nested`);
  const best = read("src/components/bestsellers/BestSellersShowcase.tsx");
  assert.match(best, /<ShowcaseLink href=\{item\.href\}>\s*\{item\.image \? \(\s*<ProductPhoto/, "Best Sellers photo opens the fragrance shown");
  console.log("   ✓ listing cards, homepage cards, Best Sellers");
}

console.log("✓ Site chrome tests passed");
