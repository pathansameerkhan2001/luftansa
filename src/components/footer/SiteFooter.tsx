import Image from "next/image";
import Link from "next/link";
import { Mail, MapPin, MessageCircle, Phone } from "lucide-react";
import type { ReactNode } from "react";
import { InstagramGlyph } from "@/components/reels/InstagramGlyph";
import { CONTACT, mailHref, SOCIAL_LINKS, STORE_NAME, telHref, whatsappHref } from "@/data/store";
import { BRAND_ASSETS, getAssetUrl } from "@/lib/assets";
import { loadPublished } from "@/lib/cms/loader";
import { NAV_COLLECTIONS_DEFAULT, NAV_COLLECTIONS_MODULE, resolveNavCollections, toCollectionsMenu } from "@/lib/cms/modules/nav-collections";
import { REELS_SECTION_MODULE } from "@/lib/cms/modules/reels";
import { ABOUT_ROUTE } from "@/lib/routes";
import { livePolicyLinks } from "@/lib/storefront/policies";
import { hasActiveAttar } from "@/lib/storefront/site-links";
import { resolveInstagramProfileUrl } from "@/lib/storefront/social-links";

/* ------------------------------------------------------------------ logo --- */

// Same non-destructive window onto the original logo as the header (artwork +
// wordmark, tagline excluded). The image file itself is never altered.
const LOGO = BRAND_ASSETS.logo;
const WINDOW = { x: 175, y: 212, width: 903, height: 1074 } as const;
const pct = (n: number) => `${(n * 100).toFixed(4)}%`;

function FooterBrand() {
  return (
    <Link
      href="/"
      aria-label={`${STORE_NAME} — home`}
      className="group inline-flex items-center gap-4 rounded-2xl focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#8c6d37]"
      data-footer-brand
    >
      <span className="inline-block shrink-0 rounded-2xl bg-brand-ivory p-2.5 ring-1 ring-brand-gold/40">
        <span className="relative block h-[72px] overflow-hidden" style={{ aspectRatio: `${WINDOW.width} / ${WINDOW.height}` }}>
          <Image
            src={getAssetUrl(LOGO.key)}
            alt=""
            width={LOGO.width}
            height={LOGO.height}
            // Same quality and sizes as the header logo: the browser reuses that file instead of downloading a second copy.
            quality={85}
            sizes="(min-width: 1024px) 150px, 100px"
            className="absolute mix-blend-multiply"
            style={{
              width: pct(LOGO.width / WINDOW.width),
              height: pct(LOGO.height / WINDOW.height),
              left: pct(-WINDOW.x / WINDOW.width),
              top: pct(-WINDOW.y / WINDOW.height),
              maxWidth: "none",
            }}
          />
        </span>
      </span>
      {/* Visible brand name; the logo image is decorative here (the link is named by aria-label). */}
      <span className="min-w-0 font-serif text-[24px] leading-tight font-semibold text-brand-black">{STORE_NAME}</span>
    </Link>
  );
}

/* ----------------------------------------------------------------- links --- */

interface FooterLink {
  label: string;
  href: string;
}

/**
 * Every footer link leads to an existing, finished page; nothing is invented.
 * Content-dependent links are listed only while their page exists: Attar while
 * an Attar product is active, collections while enabled in Admin → Collections
 * Menu, each policy page while it is not deactivated in Admin.
 */
async function footerLinks(): Promise<{ shop: FooterLink[]; care: FooterLink[]; policies: FooterLink[] }> {
  const [attar, collections, policies] = await Promise.all([
    hasActiveAttar().catch(() => false),
    loadPublished(NAV_COLLECTIONS_MODULE, [NAV_COLLECTIONS_DEFAULT])
      .then((r) => toCollectionsMenu(resolveNavCollections(r)))
      .catch(() => toCollectionsMenu(NAV_COLLECTIONS_DEFAULT)),
    livePolicyLinks().catch(() => []),
  ]);

  const shop: FooterLink[] = [
    { label: "Perfumes", href: "/perfumes" },
    ...(attar ? [{ label: "Attar", href: "/attar" }] : []),
    { label: "Roll-On", href: "/roll-on" },
    ...(collections?.items ?? []),
    { label: "Personality Collection", href: "/collections/personality" },
    { label: "Explore by Notes", href: "/notes" },
    { label: "Best Sellers", href: "/best-sellers" },
  ];
  return {
    // One entry per destination (e.g. the Roll-On collection links to /roll-on).
    shop: shop.filter((l, i) => shop.findIndex((o) => o.href === l.href) === i),
    care: [
      { label: "Contact Us", href: "/contact" },
      { label: "About Us", href: ABOUT_ROUTE ?? "/#brand-story-heading" },
      { label: "FAQs", href: "/faqs" },
    ],
    policies: policies.map(({ label, href }) => ({ label, href })),
  };
}

/** Text links: AA contrast at rest (brand text) and on hover (deep gold, not the light brand gold). */
const LINK =
  "text-[14px] text-brand-text/80 transition-[color] hover:text-[#7a5f2e] focus-visible:rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#8c6d37]";

function LinkColumn({ title, links, id }: { title: string; links: FooterLink[]; id: string }) {
  if (!links.length) return null;
  return (
    <nav aria-labelledby={id} data-footer-column={id}>
      <FooterHeading id={id}>{title}</FooterHeading>
      <ul className="mt-3 space-y-0.5">
        {links.map((l) => (
          <li key={l.href}>
            {/* 40px rows: comfortable touch targets without looking spaced out. */}
            <Link href={l.href} className={`inline-flex min-h-10 items-center transition-[color,translate] duration-300 hover:translate-x-0.5 motion-reduce:hover:translate-x-0 ${LINK}`}>
              {l.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

function FooterHeading({ children, id }: { children: ReactNode; id?: string }) {
  return (
    <h2 id={id} className="text-[12px] font-semibold tracking-[0.12em] text-brand-black uppercase min-[400px]:text-[13px] min-[400px]:tracking-[0.18em]">
      {children}
      <span aria-hidden="true" className="mt-2.5 block h-px w-8 bg-brand-gold" />
    </h2>
  );
}

/* ---------------------------------------------------------------- social --- */

/** Only confirmed profiles: Instagram when configured (store settings or Admin → Instagram Reels), and the store's WhatsApp number. */
function SocialLinks({ instagram }: { instagram?: string }) {
  const items = [
    ...(instagram ? [{ label: "Instagram", href: instagram, icon: <InstagramGlyph mono className="size-[18px]" /> }] : []),
    { label: "WhatsApp", href: whatsappHref(), icon: <MessageCircle className="size-[18px]" strokeWidth={1.75} /> },
  ];

  return (
    <ul className="mt-4 flex flex-wrap gap-2.5" data-footer-social>
      {items.map((i) => (
        <li key={i.label}>
          <a
            href={i.href}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={`${STORE_NAME} on ${i.label} (opens in a new tab)`}
            className="inline-flex size-11 items-center justify-center rounded-full bg-brand-ivory text-brand-black ring-1 ring-brand-gold/45 transition-[background-color,translate] duration-300 hover:-translate-y-0.5 hover:bg-brand-gold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#8c6d37] motion-reduce:hover:translate-y-0"
          >
            {i.icon}
          </a>
        </li>
      ))}
    </ul>
  );
}

/* --------------------------------------------------------------- contact --- */

function ContactDetails() {
  const mapsHref = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(CONTACT.addressLines.join(" "))}`;
  return (
    <address className="mt-3 space-y-1 text-[14px] not-italic">
      <a href={mailHref} className={`flex min-h-10 items-start gap-3 py-2.5 ${LINK}`}>
        <Mail aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-[#8c6d37]" strokeWidth={1.75} />
        <span className="min-w-0 break-words [overflow-wrap:anywhere]">
          <span className="sr-only">Email: </span>
          {CONTACT.email}
        </span>
      </a>
      <a href={telHref} className={`flex min-h-10 items-start gap-3 py-2.5 ${LINK}`}>
        <Phone aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-[#8c6d37]" strokeWidth={1.75} />
        <span>
          <span className="sr-only">Phone: </span>
          {CONTACT.phone}
        </span>
      </a>
      <a href={whatsappHref()} target="_blank" rel="noopener noreferrer" className={`flex min-h-10 items-start gap-3 py-2.5 ${LINK}`}>
        <MessageCircle aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-[#8c6d37]" strokeWidth={1.75} />
        <span>
          Chat on WhatsApp<span className="sr-only"> (opens in a new tab)</span>
        </span>
      </a>
      <a href={mapsHref} target="_blank" rel="noopener noreferrer" className={`flex min-h-10 items-start gap-3 py-2.5 ${LINK}`}>
        <MapPin aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-[#8c6d37]" strokeWidth={1.75} />
        <span>
          <span className="sr-only">Address (opens Google Maps in a new tab): </span>
          {CONTACT.addressLines.map((line) => (
            <span key={line} className="block">
              {line}
            </span>
          ))}
        </span>
      </a>
    </address>
  );
}

/* ---------------------------------------------------------------- footer --- */

export async function SiteFooter() {
  const [{ shop, care, policies }, reelsSection] = await Promise.all([
    footerLinks(),
    // Only for the Instagram profile link saved in Admin → Instagram Reels (none → no Instagram link).
    loadPublished(REELS_SECTION_MODULE, []).catch(() => null),
  ]);
  const instagram = resolveInstagramProfileUrl(SOCIAL_LINKS.instagram, reelsSection);
  const year = new Date().getFullYear();

  return (
    <footer className="relative border-t border-brand-gold/30 bg-brand-cream text-brand-black" data-site-footer>
      {/* Gold rule along the top edge. */}
      <div aria-hidden="true" className="h-[3px] bg-[linear-gradient(90deg,transparent,#c6a76a_20%,#e4cf9e_50%,#c6a76a_80%,transparent)]" />

      <div className="mx-auto grid max-w-7xl grid-cols-2 gap-x-6 gap-y-10 px-4 pt-14 pb-12 sm:px-8 sm:pt-16 md:grid-cols-3 md:gap-x-10 xl:grid-cols-[1.45fr_1fr_0.9fr_1fr_1.45fr] xl:gap-x-10">
        {/* Brand */}
        <div className="col-span-2 md:col-span-3 xl:col-span-1">
          <FooterBrand />
          <p className="mt-5 max-w-md text-[14px] leading-relaxed text-brand-text/80">
            Luftansa Fragrances brings together distinctive scents and thoughtful craftsmanship, created for every mood,
            moment and personality.
          </p>
        </div>

        <LinkColumn id="footer-shop" title="Shop" links={shop} />
        <LinkColumn id="footer-care" title="Customer Care" links={care} />
        <div className="col-span-2 md:col-span-1">
          <LinkColumn id="footer-policies" title="Policies" links={policies} />
        </div>

        {/* Contact and follow */}
        <section
          id="footer-contact"
          aria-labelledby="footer-contact-heading"
          className="col-span-2 scroll-mt-6 md:col-span-3 md:grid md:grid-cols-3 md:gap-x-10 xl:col-span-1 xl:block"
        >
          <div className="md:col-span-2">
            <FooterHeading id="footer-contact-heading">Get in Touch</FooterHeading>
            <ContactDetails />
          </div>
          <div className="mt-8 md:mt-0 xl:mt-8">
            <h3 className="text-[12px] font-semibold tracking-[0.12em] text-brand-black uppercase min-[400px]:text-[13px] min-[400px]:tracking-[0.18em]">Follow Us</h3>
            <SocialLinks instagram={instagram} />
          </div>
        </section>
      </div>

      <div className="bg-brand-black text-brand-cream">
        <p className="mx-auto max-w-7xl px-4 py-5 text-center text-[12.5px] sm:px-8" data-footer-copyright>
          © {year} {STORE_NAME}. All rights reserved.
        </p>
      </div>
    </footer>
  );
}
