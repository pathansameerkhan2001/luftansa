import {
  Bike,
  BookOpen,
  CircleCheck,
  CircleX,
  Clock,
  Cog,
  CreditCard,
  PackageCheck,
  PackageOpen,
  RotateCcw,
  Truck,
  Boxes,
  FileText,
  ImageIcon,
  LayoutDashboard,
  LayoutGrid,
  LayoutList,
  ListTree,
  Milestone,
  Clapperboard,
  Megaphone,
  Package,
  PanelTop,
  GalleryHorizontal,
  Settings,
  ScrollText,
  ShieldCheck,
  ShoppingCart,
  Tag,
  Users,
  type LucideIcon,
} from "lucide-react";

export interface AdminNavItem {
  label: string;
  href: string;
  Icon: LucideIcon;
  description: string;
}

export interface AdminNavGroup {
  label: string;
  items: readonly AdminNavItem[];
}

const DASHBOARD: AdminNavItem = { label: "Dashboard", href: "/admin", Icon: LayoutDashboard, description: "Store overview and recent activity." };
const PRODUCTS: AdminNavItem = { label: "Products", href: "/admin/products", Icon: Package, description: "Fragrances, sizes, prices, images and SEO." };
const HERO: AdminNavItem = { label: "Hero Section", href: "/admin/hero", Icon: PanelTop, description: "Homepage hero images, videos, heading and button." };
const HERO_SLIDES: AdminNavItem = { label: "Hero Slides", href: "/admin/hero-slides", Icon: GalleryHorizontal, description: "Several homepage hero slides: images or videos, text, order, autoplay and transition." };
const ANNOUNCEMENT: AdminNavItem = { label: "Announcement Bar", href: "/admin/announcement-bar", Icon: Megaphone, description: "Messages in the bar above the header: order, schedule and display." };
const BRAND_STORY: AdminNavItem = { label: "Brand Story", href: "/admin/brand-story", Icon: BookOpen, description: "Homepage “Our Brand” section: image, story, button and layout." };
const COLLECTIONS: AdminNavItem = { label: "Homepage Collections", href: "/admin/collections", Icon: LayoutGrid, description: "Personality and Roll-On collections: products, headings, badges and design." };
const NAV_COLLECTIONS: AdminNavItem = { label: "Collections Menu", href: "/admin/nav-collections", Icon: ListTree, description: "Header COLLECTIONS dropdown: collections, pages, images, products and order." };
const PRODUCT_PAGE: AdminNavItem = { label: "Product Page Sections", href: "/admin/product-page", Icon: LayoutList, description: "Show or hide the Description and FAQ sections on product pages." };
const TRUST_TAGS: AdminNavItem = { label: "Product Trust Tags", href: "/admin/trust-tags", Icon: ShieldCheck, description: "Quality tags on every product page: labels, order and visibility." };
const OUR_STORY: AdminNavItem = { label: "Our Story", href: "/admin/our-story", Icon: Milestone, description: "The Our Story page: brand statement, why we started and the journey steps." };
const POLICIES: AdminNavItem = { label: "Policy Pages", href: "/admin/policies", Icon: ScrollText, description: "Shipping, Return, Privacy and Terms pages: text, preview and publishing." };
const REELS: AdminNavItem = { label: "Instagram Reels", href: "/admin/reels", Icon: Clapperboard, description: "Homepage Reels: Instagram links, order and visibility." };
const ORDERS: AdminNavItem = { label: "All Orders", href: "/admin/orders", Icon: ShoppingCart, description: "Online and WhatsApp orders: search, filters and order details." };
const orderView = (view: string, label: string, Icon: LucideIcon, description: string): AdminNavItem => ({ label, href: `/admin/orders/view/${view}`, Icon, description });
const ORDER_SECTIONS: readonly AdminNavItem[] = [
  orderView("pending", "Pending Orders", Clock, "WhatsApp orders to confirm and online orders awaiting payment."),
  orderView("confirmed", "Confirmed", CircleCheck, "Paid online orders and confirmed WhatsApp orders, ready to process."),
  orderView("processing", "Processing", Cog, "Orders being prepared."),
  orderView("packed", "Packed", PackageOpen, "Packed orders waiting for the courier."),
  orderView("shipped", "Shipped", Truck, "Orders handed to the courier."),
  orderView("out-for-delivery", "Out for Delivery", Bike, "Orders out for delivery."),
  orderView("delivered", "Delivered", PackageCheck, "Delivered orders."),
  orderView("cancelled", "Cancelled", CircleX, "Cancelled orders."),
  orderView("failed-payments", "Failed Payments", CreditCard, "Online orders whose payment failed."),
];
const CUSTOMERS: AdminNavItem = { label: "Customers", href: "/admin/customers", Icon: Users, description: "Customers by mobile number, with their order history." };
const RETURNS: AdminNavItem = { label: "Returns & Refunds", href: "/admin/returns", Icon: RotateCcw, description: "Return requests from customers, refund requests and the return settings." };
const MEDIA: AdminNavItem = { label: "Media Library", href: "/admin/media", Icon: ImageIcon, description: "Images and videos, usage and safe deletion." };

/**
 * Sidebar navigation, grouped. Only modules that genuinely work are listed
 * (no non-functional entries). Website pages are added in Phase 3B as each
 * one is built (docs/phase-3b-plan.md).
 */
export const ADMIN_NAV_GROUPS: readonly AdminNavGroup[] = [
  { label: "Store Management", items: [DASHBOARD, PRODUCTS] },
  { label: "Orders", items: [ORDERS, ...ORDER_SECTIONS, CUSTOMERS, RETURNS] },
  { label: "Website", items: [HERO_SLIDES, HERO, ANNOUNCEMENT, NAV_COLLECTIONS, COLLECTIONS, BRAND_STORY, OUR_STORY, REELS, TRUST_TAGS, PRODUCT_PAGE, POLICIES] },
  { label: "Media", items: [MEDIA] },
];

/** Every sidebar entry (flattened). */
export const ADMIN_NAV: readonly AdminNavItem[] = ADMIN_NAV_GROUPS.flatMap((g) => g.items);

/**
 * Pages that still exist as placeholders but are hidden from the sidebar until
 * they have genuine functionality (replaced by real modules in later phases).
 * Kept only for page titles.
 */
const HIDDEN_PAGES: readonly AdminNavItem[] = [
  { label: "Inventory", href: "/admin/inventory", Icon: Boxes, description: "Stock levels, low-stock warnings and history." },
  { label: "Website Content", href: "/admin/content", Icon: FileText, description: "Homepage sections from the announcement bar to the FAQ." },
  { label: "Promotions", href: "/admin/promotions", Icon: Tag, description: "Discounts, offers and promotional banners." },
  { label: "Store Settings", href: "/admin/settings", Icon: Settings, description: "Contact details, WhatsApp, social links and shipping." },
];

export const ADMIN_PAGES: readonly AdminNavItem[] = [...ADMIN_NAV, ...HIDDEN_PAGES];

export function isActiveAdminPath(pathname: string, href: string): boolean {
  if (href === "/admin") return pathname === "/admin";
  // "All Orders" covers the list and order details, not the status sections (/admin/orders/view/…).
  if (href === "/admin/orders") return pathname === href || (pathname.startsWith("/admin/orders/") && !pathname.startsWith("/admin/orders/view/"));
  return pathname === href || pathname.startsWith(`${href}/`);
}
