import type { ReactNode } from "react";
import { AnnouncementBar } from "./AnnouncementBar";
import { BrandLogo } from "./BrandLogo";
import { DesktopNav } from "./DesktopNav";
import { MobileMenu } from "./MobileMenu";
import { loadPrimaryNav } from "./primary-nav";
import { UtilityNav } from "./UtilityNav";

/**
 * Site header: announcement bar, then one compact row:
 *   logo + "Luftansa Fragrances" (left) · navigation (centre, lg+) · search, account, bag (right).
 * Below lg the navigation opens from the menu button at the far right (drawer).
 * Fixed row heights, so nothing shifts while the page loads.
 *
 * Server Component; only DesktopNav (active link, dropdown), SearchToggle and
 * MobileMenu (drawer) ship client JavaScript. The navigation items, including
 * the COLLECTIONS dropdown, come from Admin → Collections Menu.
 * `announcement` replaces the live announcement bar (admin previews only).
 */
export async function SiteHeader({ announcement }: { announcement?: ReactNode } = {}) {
  const nav = await loadPrimaryNav();
  return (
    <header className="w-full">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-2 focus:z-[60] focus:bg-brand-ivory focus:px-4 focus:py-2 focus:text-sm focus:text-brand-black focus:outline-1 focus:outline-brand-gold"
      >
        Skip to content
      </a>

      {announcement === undefined ? <AnnouncementBar /> : announcement}

      {/* `relative`: the search panel opens directly beneath this row. */}
      <div className="relative z-30 border-b border-brand-gold/25 bg-brand-ivory" data-header-row>
        <div className="mx-auto flex h-[74px] max-w-7xl items-center gap-2 px-3 py-1.5 min-[375px]:h-[78px] min-[375px]:gap-3 min-[375px]:px-4 min-[400px]:h-[84px] sm:h-[92px] sm:px-6 sm:py-2 lg:h-[120px] lg:gap-6 lg:px-8 lg:py-2.5 xl:h-[126px]">
          <BrandLogo />
          <div className="hidden min-w-0 flex-1 justify-center lg:flex">
            <DesktopNav items={nav} />
          </div>
          <div className="ml-auto flex shrink-0 items-center lg:ml-0">
            <UtilityNav />
            <MobileMenu items={nav} />
          </div>
        </div>
      </div>
    </header>
  );
}
