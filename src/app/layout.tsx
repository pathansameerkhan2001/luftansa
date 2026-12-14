import type { Metadata, Viewport } from "next";
import { GeistSans } from "geist/font/sans";
import localFont from "next/font/local";
import "./globals.css";
import { CartBridge } from "@/components/cart/CartBridge";
import { SiteFooter } from "@/components/footer/SiteFooter";
import { SiteHeader } from "@/components/header/SiteHeader";
import { StorefrontChrome } from "@/components/layout/StorefrontChrome";
import { RevealObserver } from "@/components/layout/RevealObserver";

// Geist is self-hosted via Vercel's official `geist` package (SIL OFL 1.1) and
// exposes --font-geist-sans. Geist Mono (--font-geist-mono) is only used by the
// admin, so it is loaded in src/app/admin/layout.tsx: declared here, Next.js
// preloaded its 70 KB file on every storefront page, ahead of the hero image.
const geistSans = GeistSans;

// Editorial serif for headings (hero, section titles). Self-hosted (SIL OFL 1.1,
// see fonts/cormorant-garamond/OFL.txt) so builds never depend on Google Fonts.
const cormorant = localFont({
  variable: "--font-cormorant",
  src: [
    { path: "./fonts/cormorant-garamond/cormorant-garamond-latin-500-normal.woff2", weight: "500", style: "normal" },
    { path: "./fonts/cormorant-garamond/cormorant-garamond-latin-500-italic.woff2", weight: "500", style: "italic" },
    { path: "./fonts/cormorant-garamond/cormorant-garamond-latin-600-normal.woff2", weight: "600", style: "normal" },
    { path: "./fonts/cormorant-garamond/cormorant-garamond-latin-600-italic.woff2", weight: "600", style: "italic" },
  ],
  display: "swap",
  fallback: ["Times New Roman", "Georgia", "serif"],
  adjustFontFallback: "Times New Roman",
});

// Icons, the Apple touch icon and the Open Graph image are file-based
// (src/app/favicon.ico, icon.png, apple-icon.png, opengraph-image.jpg), all
// made from the Luftansa hummingbird logo. On Vercel, Next.js resolves their
// absolute URLs from the production domain automatically.
export const metadata: Metadata = {
  title: "Luftansa Fragrances",
  description: "Luxury perfumes, attars and roll-ons by Luftansa Fragrances.",
  applicationName: "Luftansa Fragrances",
  openGraph: {
    type: "website",
    siteName: "Luftansa Fragrances",
    title: "Luftansa Fragrances",
    description: "Luxury perfumes, attars and roll-ons by Luftansa Fragrances.",
    locale: "en_IN",
  },
  twitter: { card: "summary_large_image" },
};

export const viewport: Viewport = {
  themeColor: "#fffdf8",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" data-scroll-behavior="smooth">
      <body
        className={`${geistSans.variable} ${cormorant.variable} antialiased`}
      >
        {/* Storefront header/footer (unchanged); hidden only inside /admin, which has its own layout. */}
        <StorefrontChrome>
          <SiteHeader />
        </StorefrontChrome>
        <div id="main-content" tabIndex={-1} className="relative outline-none">
          {children}
        </div>
        <StorefrontChrome>
          <SiteFooter />
          {/* Shopping bag: receives "add to bag" events and confirms them. */}
          <CartBridge />
        </StorefrontChrome>
        {/* Scroll reveals for elements marked data-reveal / data-reveal-stagger (none in /admin). */}
        <RevealObserver />
      </body>
    </html>
  );
}
