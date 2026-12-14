import type { Metadata } from "next";
import { GeistMono } from "geist/font/mono";
import type { ReactNode } from "react";

export const metadata: Metadata = {
  title: { default: "Admin | Luftansa Fragrance Craft Hub", template: "%s | Luftansa Admin" },
  robots: { index: false, follow: false },
};

/**
 * Admin root: separate from the storefront (storefront header/footer are hidden here by StorefrontChrome).
 * Geist Mono (order ids, codes: `font-mono`) is loaded here, not in the root layout, so storefront
 * pages never preload it.
 */
export default function AdminRootLayout({ children }: { children: ReactNode }) {
  return <div className={`${GeistMono.variable} min-h-dvh bg-[#f6f2ea]`}>{children}</div>;
}
