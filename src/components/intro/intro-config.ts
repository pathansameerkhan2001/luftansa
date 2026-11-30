/**
 * Brand intro configuration (pure, no I/O; safe in server and client code).
 *
 * The intro animates the ORIGINAL logo bitmap (BRAND_ASSETS.logo, 1183×1600
 * JPEG). Nothing is redrawn or traced: every layer is the same image, at the
 * same position and size, shown through a different clip region. With all
 * layers visible the composite is exactly the original artwork.
 *
 * The regions below are in source pixels and were verified against every ink
 * pixel of the file (anti-aliasing included): none falls outside them, and
 * only the few stem pixels in the bird/botanical seam overlap fall in two.
 *
 *   botanical  hill, stems and the two left flowers
 *   bird       the hummingbird WITH the flower it feeds from: the beak runs
 *              through that flower's petals, so the two cannot be separated
 *              without leaving gaps. The cut crosses the stem just below the
 *              flower (≈ x 505, y 585); the two layers overlap there by
 *              SEAM_OVERLAP source pixels (identical pixels, so no visible seam).
 *   wordmark   "Luftansa"
 *   subline    "FRAGRANCE CRAFT HUB" (part of the logo, unchanged)
 */

export const LOGO_SOURCE = { width: 1183, height: 1600 } as const;

/** Overlap of the bird and botanical layers along their cut (source px). */
export const SEAM_OVERLAP = 6;

export type IntroLayerId = "botanical" | "bird" | "wordmark" | "subline";

export const INTRO_LAYERS: Record<IntroLayerId, readonly (readonly [number, number])[]> = {
  botanical: [[225, 232], [488, 232], [488, 575], [512, 592], [520, 650], [520, 962], [225, 962]],
  // Its cut sits 6px inside the botanical side (SEAM_OVERLAP): the few stem pixels there are drawn by both
  // layers, identically, so the anti-aliased clip edges never leave a hairline gap in the stem.
  bird: [[482, 450], [1030, 450], [1030, 962], [640, 962], [640, 650], [514, 650], [506, 592], [482, 575]],
  wordmark: [[290, 1098], [962, 1098], [962, 1274], [290, 1274]],
  subline: [[183, 1298], [1074, 1298], [1074, 1380], [183, 1380]],
};

/** CSS clip-path for a layer, in percentages of the full image box. */
export function layerClipPath(points: readonly (readonly [number, number])[]): string {
  const pct = (v: number, of: number) => `${((v / of) * 100).toFixed(3)}%`;
  return `polygon(${points.map(([x, y]) => `${pct(x, LOGO_SOURCE.width)} ${pct(y, LOGO_SOURCE.height)}`).join(", ")})`;
}

/**
 * Whether a usePathname() value is the homepage, for the server render.
 *
 * When Vercel's ISR regenerates the homepage (revalidate), it renders the
 * route by its output name, so on the server usePathname() returns "/index",
 * not "/". Gating on "/" alone made every regenerated homepage HTML ship
 * without the overlay and its boot script, so the intro never played in
 * production. The boot script still checks the real location.pathname === "/"
 * in the browser, so this only decides whether the markup is in the HTML.
 */
export function isHomePath(pathname: string | null): boolean {
  return pathname === "/" || pathname === "/index";
}

/** Session cookie (no expiry: cleared when the browser closes, shared by all tabs). Functional only, no identifier. */
export const INTRO_COOKIE = "luftansa_intro";
/** Attribute set on <html> while the intro should play. */
export const INTRO_ATTR = "data-intro";

/**
 * Inline boot script, run before anything in <body> is painted: plays the
 * intro only on a fresh load of the homepage, once per browser session (all
 * tabs). If the cookie cannot be stored (cookies blocked) the intro is skipped
 * rather than repeated. Without JavaScript the attribute is never set, so the
 * intro stays hidden.
 */
export const INTRO_BOOT_SCRIPT = `(function(){try{if(location.pathname!=="/")return;var r=/(?:^|;\\s*)${INTRO_COOKIE}=1(?:;|$)/;if(r.test(document.cookie))return;document.cookie="${INTRO_COOKIE}=1; path=/; SameSite=Lax";if(!r.test(document.cookie))return;document.documentElement.setAttribute(${JSON.stringify(INTRO_ATTR)},"play")}catch(e){}})();`;

/** Longest the intro can stay on screen (safety net if an animation event never fires). */
export const INTRO_MAX_MS = 4500;
