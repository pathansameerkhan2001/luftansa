import Image from "next/image";
import Link from "next/link";
import { BRAND_ASSETS, getAssetUrl } from "@/lib/assets";
import { HEADER_BRAND_NAME, LOGO_MARK_WINDOW } from "./brand-mark";

const logo = BRAND_ASSETS.logo;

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
      className="group flex min-w-0 items-center gap-1.5 focus-visible:outline-1 focus-visible:outline-offset-4 focus-visible:outline-brand-gold min-[375px]:gap-2 sm:gap-3"
      data-header-brand
    >
      {/* Fixed-size frame with the window's aspect ratio: no layout shift. 44 / 50 / 58 / 74px tall, inside the fixed 64 / 68 / 88px header row. */}
      <span className="relative block h-11 shrink-0 overflow-hidden min-[375px]:h-[50px] sm:h-[58px] lg:h-[74px]" style={{ aspectRatio: `${W.width} / ${W.height}` }}>
        <Image
          src={getAssetUrl(logo.key)}
          alt=""
          width={logo.width}
          height={logo.height}
          loading="eager"
          quality={85}
          sizes="(min-width: 1024px) 120px, 96px"
          className="absolute mix-blend-multiply"
          style={imageStyle}
        />
      </span>
      {/* Never pushes the header tools off a very narrow screen: it would truncate first (it fits from 320px). */}
      <span className="min-w-0 truncate py-1 font-serif text-[16px] leading-none font-semibold tracking-[0.015em] text-brand-black min-[375px]:text-[19px] min-[400px]:text-[22px] sm:text-[25px] lg:text-[25px] xl:text-[29px]">
        {HEADER_BRAND_NAME}
      </span>
    </Link>
  );
}
