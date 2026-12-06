import Image from "next/image";
import { Fragment } from "react";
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
        The name as a stacked two-line lockup where space is tight (phones, and
        1024–1279px beside the full menu), on one line where there is room
        (640–1023px and from 1280px). The space between the words stays in the
        text, so the link's accessible name is "Luftansa Fragrances".
      */}
      <span
        className="flex min-w-0 flex-col py-1 font-serif text-[20px] leading-[1.02] font-semibold tracking-[0.015em] whitespace-nowrap text-brand-black min-[375px]:text-[22px] min-[400px]:text-[25px] sm:flex-row sm:gap-[0.28em] sm:text-[28px] sm:leading-none lg:flex-col lg:gap-0 lg:text-[30px] lg:leading-[1.02] xl:flex-row xl:gap-[0.28em] xl:text-[36px] xl:leading-none"
        data-header-wordmark
      >
        {words.map((w, i) => (
          <Fragment key={w}>
            {i ? " " : null}
            <span>{w}</span>
          </Fragment>
        ))}
      </span>
    </Link>
  );
}
