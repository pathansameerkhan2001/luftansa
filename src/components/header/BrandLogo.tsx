import Image from "next/image";
import Link from "next/link";
import { BRAND_ASSETS, getAssetUrl } from "@/lib/assets";
import { HEADER_BRAND_NAME, LOGO_MARK_WINDOW } from "./brand-mark";

const logo = BRAND_ASSETS.logo;
const words = HEADER_BRAND_NAME.split(" ");

const W = LOGO_MARK_WINDOW;
const pct = (n: number) => `${(n * 100).toFixed(4)}%`;
const imageStyle = {
  width: pct(logo.width / W.width),
  height: pct(logo.height / W.height),
  left: pct(-W.x / W.width),
  top: pct(-W.y / W.height),
  maxWidth: "none",
} as const;

/**
 * Header brand block: the official logo artwork on the left with the brand
 * name beside it, vertically centred. Server Component (no client JavaScript).
 * Not a priority image: the page's own hero is the only preloaded asset.
 */
export function BrandLogo() {
  return (
    <Link
      href="/"
      className="group flex min-w-0 shrink-0 items-center gap-1.5 focus-visible:outline-1 focus-visible:outline-offset-4 focus-visible:outline-brand-gold min-[375px]:gap-2 sm:gap-3"
      data-header-brand
    >
      {/* Fixed-size frame with the window's aspect ratio: no layout shift. 50 / 54 / 60 / 64 / 92px tall, inside the fixed 68 / 72 / 76 / 80 / 108px header row. */}
      <span className="relative block h-[50px] shrink-0 overflow-hidden min-[375px]:h-[54px] min-[400px]:h-[60px] sm:h-[64px] lg:h-[92px]" style={{ aspectRatio: `${W.width} / ${W.height}` }}>
        <Image
          src={getAssetUrl(logo.key)}
          alt=""
          width={logo.width}
          height={logo.height}
          loading="eager"
          quality={85}
          sizes="(min-width: 1024px) 150px, 100px"
          className="absolute mix-blend-multiply"
          style={imageStyle}
        />
      </span>
      {/*
        Two-line lockup at every width, left-aligned: "Luftansa" large and bold
        (semibold plus a hairline stroke, the site's "Luftansa" wordmark
        treatment: only the 500/600 weights are bundled), "Fragrances" smaller
        and lighter directly beneath. The space between the words stays in the
        text, so the link's accessible name is "Luftansa Fragrances".
      */}
      <span className="flex min-w-0 flex-col items-start py-1 font-serif whitespace-nowrap text-brand-black" data-header-wordmark>
        <span
          className="text-[23px] leading-none font-semibold tracking-[0.01em] [-webkit-text-stroke:0.35px_currentColor] min-[375px]:text-[25px] min-[400px]:text-[27px] sm:text-[30px] lg:text-[32px] lg:[-webkit-text-stroke:0.45px_currentColor] xl:text-[36px]"
          data-wordmark-primary
        >
          {words[0]}
        </span>{" "}
        <span
          className="mt-[0.18em] text-[14px] leading-none font-medium tracking-[0.06em] text-brand-black/80 min-[375px]:text-[15px] min-[400px]:text-[16px] sm:text-[17.5px] lg:text-[18.5px] xl:text-[20.5px]"
          data-wordmark-secondary
        >
          {words.slice(1).join(" ")}
        </span>
      </span>
    </Link>
  );
}
