import Link from "next/link";
import { Heart, LayoutDashboard, ShoppingBag, User, type LucideIcon } from "lucide-react";
import { CartCountBadge } from "@/components/cart/CartCountBadge";
import { SHOW_CART_ICON, SHOW_WISHLIST_ICON, UTILITY_LINKS } from "./nav-config";
import { SearchToggle } from "./SearchToggle";

const LINKS: { label: string; href: string; Icon: LucideIcon; hideOnMobile?: boolean }[] = [
  { ...UTILITY_LINKS.account, Icon: User, hideOnMobile: true },
  // Hidden while there is no wishlist page (see SHOW_WISHLIST_ICON).
  ...(SHOW_WISHLIST_ICON ? [{ ...UTILITY_LINKS.wishlist, Icon: Heart, hideOnMobile: true }] : []),
  // Shopping bag (see SHOW_CART_ICON).
  ...(SHOW_CART_ICON ? [{ ...UTILITY_LINKS.cart, Icon: ShoppingBag }] : []),
];

export function UtilityNav() {
  return (
    <ul aria-label="Shop tools" className="-mr-2 flex items-center sm:gap-1">
      {/* Admin dashboard: leftmost, so the existing icons keep their exact positions.
          The destination is protected by administrator authentication. No prefetch,
          so ordinary visitors never trigger admin requests. */}
      <li>
        <Link
          href="/admin"
          prefetch={false}
          aria-label="Admin dashboard"
          title="Admin dashboard"
          className="group/icon inline-flex size-10 items-center justify-center text-brand-text transition-colors duration-300 hover:text-brand-gold focus-visible:outline-1 focus-visible:outline-brand-gold"
        >
          <LayoutDashboard aria-hidden="true" className="size-5 transition-transform duration-300 ease-luxe group-hover/icon:-translate-y-px motion-reduce:transition-none" strokeWidth={1.5} />
        </Link>
      </li>
      {/* On lg+ the inline search field in the logo row replaces this icon. */}
      <li className="lg:hidden">
        <SearchToggle />
      </li>
      {LINKS.map(({ label, href, Icon, hideOnMobile }) => (
        <li key={href} className={hideOnMobile ? "hidden sm:block" : undefined}>
          <Link
            href={href}
            aria-label={label}
            title={label}
            className="group/icon relative inline-flex size-10 items-center justify-center text-brand-text transition-colors duration-300 hover:text-brand-gold focus-visible:outline-1 focus-visible:outline-brand-gold"
          >
            <Icon aria-hidden="true" className="size-5 transition-transform duration-300 ease-luxe group-hover/icon:-translate-y-px motion-reduce:transition-none" strokeWidth={1.5} />
            {href === UTILITY_LINKS.cart.href ? <CartCountBadge /> : null}
          </Link>
        </li>
      ))}
    </ul>
  );
}
