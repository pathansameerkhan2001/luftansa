import Link from "next/link";
import { Heart, ShoppingBag, User, type LucideIcon } from "lucide-react";
import { CartCountBadge } from "@/components/cart/CartCountBadge";
import { SHOW_CART_ICON, SHOW_WISHLIST_ICON, UTILITY_LINKS } from "./nav-config";
import { SearchToggle } from "./SearchToggle";

const ICON_LINK =
  "group/icon relative inline-flex size-9 items-center min-[375px]:size-10 lg:size-11 justify-center text-brand-text transition-colors duration-200 hover:text-brand-gold focus-visible:outline-1 focus-visible:outline-brand-gold";
const ICON = "size-5 min-[375px]:size-[21px] lg:size-[22px]";

const LINKS: { label: string; href: string; Icon: LucideIcon; hideOnMobile?: boolean }[] = [
  // Account: in the menu drawer on phones, an icon from 640px.
  { ...UTILITY_LINKS.account, Icon: User, hideOnMobile: true },
  // Hidden while there is no wishlist page (see SHOW_WISHLIST_ICON).
  ...(SHOW_WISHLIST_ICON ? [{ ...UTILITY_LINKS.wishlist, Icon: Heart, hideOnMobile: true }] : []),
  // Shopping bag (see SHOW_CART_ICON).
  ...(SHOW_CART_ICON ? [{ ...UTILITY_LINKS.cart, Icon: ShoppingBag }] : []),
];

/**
 * Header tools on the right: search, account and shopping bag. There is no
 * admin link on the public site: the dashboard is reached by going to /admin.
 */
export function UtilityNav() {
  return (
    <ul aria-label="Shop tools" className="flex items-center lg:gap-0.5">
      <li>
        <SearchToggle />
      </li>
      {LINKS.map(({ label, href, Icon, hideOnMobile }) => (
        <li key={href} className={hideOnMobile ? "hidden sm:block" : undefined}>
          <Link href={href} aria-label={label} title={label} className={ICON_LINK} data-header-tool={href.slice(1)}>
            <Icon aria-hidden="true" className={ICON} strokeWidth={1.5} />
            {href === UTILITY_LINKS.cart.href ? <CartCountBadge /> : null}
          </Link>
        </li>
      ))}
    </ul>
  );
}
