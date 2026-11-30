import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { INTRO_ATTR, INTRO_BOOT_SCRIPT, INTRO_COOKIE, INTRO_LAYERS, INTRO_MAX_MS, LOGO_SOURCE, isHomePath, SEAM_OVERLAP, layerClipPath } from "@/components/intro/intro-config";
import { BRAND_ASSETS } from "@/lib/assets";

const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");

console.log("--- Testing brand intro ---");

/** A fake document.cookie jar (session cookies only). `blocked` ignores writes, like a browser with cookies disabled. */
function jar(blocked = false) {
  const cookies = new Map<string, string>();
  return {
    cookies,
    get cookie() {
      return [...cookies].map(([k, v]) => `${k}=${v}`).join("; ");
    },
    set cookie(value: string) {
      if (blocked) return;
      const [pair] = value.split(";");
      const [k, v] = pair.split("=");
      cookies.set(k.trim(), v);
    },
  };
}

/** Runs the inline boot script against a fake browser; returns the <html> attribute it set (if any). */
function boot(pathname: string, cookies: ReturnType<typeof jar>) {
  const attrs = new Map<string, string>();
  const document = Object.defineProperties({ documentElement: { setAttribute: (k: string, v: string) => void attrs.set(k, v) } }, {
    cookie: { get: () => cookies.cookie, set: (v: string) => (cookies.cookie = v) },
  });
  new Function("location", "document", INTRO_BOOT_SCRIPT)({ pathname }, document);
  return attrs.get(INTRO_ATTR);
}

console.log("1. Once per browser session (all tabs), homepage only...");
{
  const session = jar();
  assert.equal(boot("/", session), "play", "fresh homepage visit plays");
  assert.equal(session.cookies.get(INTRO_COOKIE), "1", "remembered in a session cookie");
  assert.equal(boot("/", session), undefined, "reload, another tab, return later in the same session: no replay");
  assert.match(INTRO_BOOT_SCRIPT, /path=\/; SameSite=Lax"/);
  assert.ok(!/max-age|expires/i.test(INTRO_BOOT_SCRIPT), "session cookie: cleared when the browser closes");
  assert.equal(boot("/perfumes", jar()), undefined, "other entry pages: never");
  assert.equal(boot("/products/black-velvet", jar()), undefined);
  assert.equal(boot("/", jar(true)), undefined, "cookies blocked: skipped rather than repeated on every visit");
  const other = jar();
  other.cookie = "theme=dark";
  other.cookie = "xluftansa_intro=1";
  assert.equal(boot("/", other), "play", "unrelated cookies do not count");
  assert.equal(boot("/", jar()), "play", "a new browser session plays again");
  console.log("   ✓ fresh homepage load once per browser session; other pages, repeats and blocked cookies skip");
}

console.log("2. Logo layers: the original asset, inside its bounds...");
{
  assert.equal(BRAND_ASSETS.logo.key, "logo/logo.jpeg");
  assert.deepEqual([BRAND_ASSETS.logo.width, BRAND_ASSETS.logo.height], [LOGO_SOURCE.width, LOGO_SOURCE.height]);
  assert.deepEqual(Object.keys(INTRO_LAYERS), ["botanical", "bird", "wordmark", "subline"]);
  for (const [id, pts] of Object.entries(INTRO_LAYERS)) {
    assert.ok(pts.length >= 4, id);
    for (const [x, y] of pts) assert.ok(x >= 0 && x <= LOGO_SOURCE.width && y >= 0 && y <= LOGO_SOURCE.height, `${id} inside the image`);
  }
  // The bird layer's cut is the botanical cut moved SEAM_OVERLAP px into the botanical side (no hairline gap in the stem).
  const botanicalCut = [[488, 575], [512, 592], [520, 650]];
  for (const [x, y] of botanicalCut) {
    assert.ok(INTRO_LAYERS.botanical.some(([bx, by]) => bx === x && by === y), "botanical cut point");
    assert.ok(INTRO_LAYERS.bird.some(([bx, by]) => bx === x - SEAM_OVERLAP && by === y), "bird cut overlaps by SEAM_OVERLAP");
  }
  assert.equal(layerClipPath([[0, 0], [1183, 0], [1183, 1600], [0, 1600]]), "polygon(0.000% 0.000%, 100.000% 0.000%, 100.000% 100.000%, 0.000% 100.000%)");
  console.log("   ✓ BRAND_ASSETS.logo (1183×1600), four layers, shared cut, percentage clip paths");
}

console.log("3. Overlay: accessible, skippable, never blocking, reduced motion, no new libraries...");
{
  const overlay = read("src/components/intro/BrandIntroOverlay.tsx");
  const css = read("src/components/intro/brand-intro.module.css");
  assert.match(overlay, /if \(!isHomePath\(pathname\)\) return null;/, "homepage only");
  // Regression: Vercel ISR regenerates the homepage with usePathname() === "/index"; the
  // overlay + boot script must still be in that HTML, or the intro never plays in production.
  assert.equal(isHomePath("/"), true);
  assert.equal(isHomePath("/index"), true, "ISR-regenerated homepage HTML keeps the intro");
  for (const p of ["/perfumes", "/products/black-velvet", "/index/x", "/indexes", null]) assert.equal(isHomePath(p), false, String(p));
  assert.equal(boot("/index", jar()), undefined, "a literal /index URL never plays (browser checks the real path)");
  assert.match(overlay, /<div aria-hidden="true">/, "decorative visuals hidden from assistive tech");
  assert.match(overlay, /<span>Skip intro<\/span>/);
  assert.match(overlay, /\["pointerdown", "keydown", "wheel", "touchstart"\]/, "any interaction dismisses it");
  assert.match(overlay, /INTRO_MAX_MS/, "safety timeout");
  assert.ok(INTRO_MAX_MS <= 4500);
  assert.match(overlay, /removeAttribute\(INTRO_ATTR\)/);
  assert.match(overlay, /alt="" decoding="async"/);
  assert.match(css, /:global\(html\[data-intro="play"\]\) \.root \{\s*display: block;/, "hidden unless the boot script asked for it");
  assert.match(css, /\.root \{\s*display: none;/);
  assert.match(css, /@media \(prefers-reduced-motion: reduce\)/);
  assert.match(css, /animation: rootOut 0\.6s [^;]+ 3s forwards;/, "ends by 3.6s");
  assert.ok(!/scale\((1\.[1-9]|[2-9])/.test(css), "no large zooms");
  assert.match(read("src/components/intro/BrandIntro.tsx"), /getImageProps/, "custom /media loader, not /_next/image");
  const layout = read("src/app/layout.tsx");
  assert.ok(layout.indexOf("<BrandIntro />") < layout.indexOf("<SiteHeader />"), "first in <body>: covers the page before paint");
  const pkg = JSON.parse(read("package.json")) as { dependencies: Record<string, string>; devDependencies: Record<string, string> };
  for (const lib of ["gsap", "lottie-web", "lottie-react", "@lottiefiles/react-lottie-player", "@rive-app/react-canvas", "framer-motion", "motion"]) {
    assert.ok(!(lib in pkg.dependencies) && !(lib in pkg.devDependencies), `no ${lib}`);
  }
  console.log("   ✓ homepage-only, aria-hidden visuals, Skip + any interaction, safety timeout, reduced motion, ≤3.6s, CSS only");
}

console.log("All brand intro tests passed.");
