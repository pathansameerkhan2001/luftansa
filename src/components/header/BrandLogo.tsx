import Image from "next/image";
import Link from "next/link";
import { HummingbirdPerch } from "@/components/motion/HummingbirdPerch";
import { BRAND_ASSETS, getAssetUrl } from "@/lib/assets";
import { SearchForm } from "./SearchForm";

const logo = BRAND_ASSETS.logo;

/**
 * Non-destructive display window onto the original logo (1183×1600).
 *
 * Measured ink bands in the source image (px):
 *   hummingbird + flowers  y 242–951,  x 235–1018
 *   "Luftansa" wordmark    y 1110–1262, x 306–946
 *   "FRAGRANCE CRAFT HUB"  y 1310–1368  ← excluded from the window
 *
 * The window keeps the artwork + full wordmark with even breathing room and is
 * centred on the artwork's own optical centre (x≈626), cutting off at y=1286 —
 * midway in the 48px gap above the tagline. The S3 file is never altered; the
 * full image is loaded and simply positioned inside an overflow-hidden frame.
 */
const WINDOW = { x: 175, y: 212, width: 903, height: 1074 } as const;

/**
 * The logo and the search field sit above the hummingbird's flight on the header's ivory, so the bird passes
 * BEHIND them and never covers them. The backing reaches 10px past each side, feathered, so the bird
 * fades as it passes behind rather than being cut by a hard edge (10px: less than the 14px of air between the
 * perched bird and the logo).
 */
const ABOVE_BIRD =
  "relative z-[1] before:pointer-events-none before:absolute before:-inset-x-2.5 before:-z-10 before:bg-[linear-gradient(to_right,transparent,var(--brand-ivory)_10px,var(--brand-ivory)_calc(100%_-_10px),transparent)]";
/** The logo fills the band's height: feathered at the sides only (nothing reaches over the announcement bar). */
const ABOVE_BIRD_SIDES = `${ABOVE_BIRD} before:inset-y-0`;
/** The search field, mid-band: feathered above and below as well. */
const ABOVE_BIRD_ALL_SIDES = `${ABOVE_BIRD} before:-inset-y-2.5 before:[mask-image:linear-gradient(to_bottom,transparent,#000_10px,#000_calc(100%_-_10px),transparent)]`;

const pct = (n: number) => `${(n * 100).toFixed(4)}%`;
const imageStyle = {
  width: pct(logo.width / WINDOW.width),
  height: pct(logo.height / WINDOW.height),
  left: pct(-WINDOW.x / WINDOW.width),
  top: pct(-WINDOW.y / WINDOW.height),
  maxWidth: "none",
} as const;

export function BrandLogo() {
  return (
    // Clipped sideways: the hummingbird flies in from beyond the screen's right edge without widening the page.
    <div className="overflow-x-clip bg-brand-ivory">
      {/* Equal 1fr side columns keep the logo exactly centred; search sits right. */}
      {/* Small phones: slightly narrower side padding, so the bird keeps its size and still has air beside the logo. */}
      <div className="mx-auto grid max-w-7xl grid-cols-[1fr_auto_1fr] items-center px-3 py-1.5 min-[400px]:px-4 sm:px-6 sm:py-2 lg:px-8 lg:py-2.5">
        {/*
          The site-wide hummingbird landing: its flowering branch, the logo's height, on every public page; at least
          14px clear of the logo. The bird flies BEHIND the logo and the search field (they sit above it, on the
          header's ivory), so it never covers them.
        */}
        <div className="relative z-0 flex min-w-0 items-center">
          <HummingbirdPerch className="w-[min(100%_-_14px,124px)] sm:w-[min(100%_-_16px,151px)] lg:w-[min(100%,178px)]" />
        </div>
        <Link
          href="/"
          aria-label="Luftansa — home"
          className={`${ABOVE_BIRD_SIDES} block focus-visible:outline-1 focus-visible:outline-offset-4 focus-visible:outline-brand-gold`}
        >
          {/* Fixed-height frame with the window's aspect ratio: no layout shift. */}
          <span
            className="relative block h-[92px] overflow-hidden bg-brand-ivory sm:h-[112px] lg:h-[132px]"
            style={{ aspectRatio: `${WINDOW.width} / ${WINDOW.height}` }}
          >
            <Image
              src={getAssetUrl(logo.key)}
              alt="Luftansa"
              width={logo.width}
              height={logo.height}
              priority
              sizes="(min-width: 1024px) 146px, (min-width: 640px) 124px, 102px"
              className="absolute mix-blend-multiply"
              style={imageStyle}
            />
          </span>
        </Link>
        <SearchForm
          id="header-search"
          className={`${ABOVE_BIRD_ALL_SIDES} hidden w-[200px] justify-self-end self-start bg-brand-ivory lg:mt-2 lg:block xl:w-[220px]`}
        />
      </div>
    </div>
  );
}
