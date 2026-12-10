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
      className="group flex min-w-0 shrink-0 items-center gap-1.5 focus-visible:outline-1 focus-visible:outline-offset-4 focus-visible:outline-brand-gold min-[375px]:gap-2 sm:gap-3 lg:gap-3.5"
      data-header-brand
    >
      {/* Fixed-size frame with the window's aspect ratio: no layout shift. 54 / 58 / 64 / 72 / 98 / 104px tall, inside the fixed 74 / 78 / 84 / 92 / 120 / 126px header row. */}
      <span className="relative block h-[54px] shrink-0 overflow-hidden min-[375px]:h-[58px] min-[400px]:h-[64px] sm:h-[72px] lg:h-[98px] xl:h-[104px]" style={{ aspectRatio: `${W.width} / ${W.height}` }}>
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
        Two-line centred lockup at every width: "Luftansa" large and bold
        (semibold plus a hairline stroke), "Fragrances" smaller and lighter
        horizontally centred directly beneath. The space between the words
        stays in the text, so the link's accessible name is "Luftansa Fragrances".
      */}
      <span className="flex min-w-0 flex-col items-center text-center py-1 font-serif whitespace-nowrap text-brand-black" data-header-wordmark>
        <span
          className="text-[23.5px] leading-none font-semibold tracking-[0.015em] [-webkit-text-stroke:0.4px_currentColor] min-[375px]:text-[25.5px] min-[400px]:text-[28px] sm:text-[32px] lg:text-[35px] lg:[-webkit-text-stroke:0.5px_currentColor] xl:text-[40px]"
          data-wordmark-primary
        >
          {words[0]}
        </span>{" "}
        <span
          className="mt-[0.2em] text-[13.5px] leading-none font-medium tracking-[0.08em] text-brand-black/80 min-[375px]:text-[14.5px] min-[400px]:text-[15.5px] sm:text-[17.5px] lg:text-[19px] xl:text-[21.5px]"
          data-wordmark-secondary
        >
          {words.slice(1).join(" ")}
        </span>
      </span>
    </Link>
  );
}
