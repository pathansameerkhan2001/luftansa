import Image from "next/image";
import { ArrowDown, Check, FileText, MessageCircle } from "lucide-react";
import type { ReactNode } from "react";
import { ProductGrid } from "@/components/collection/ProductGrid";
import type { ProductCardData } from "@/components/collection/ProductCard";
import { Breadcrumbs, PageFrame } from "@/components/layout/PageHeader";
import { verifiedWholesaleDocuments, type WholesaleDocument, type WholesaleDocumentKind } from "@/data/wholesale-documents";
import { STORE_NAME, whatsappHref } from "@/data/store";
import { LOGO_MARK_WINDOW as W } from "@/components/header/brand-mark";
import { BRAND_ASSETS, getAssetUrl } from "@/lib/assets";
import type { NavCollection } from "@/lib/cms/modules/nav-collections";
import { WHOLESALE_DOCUMENTS_MESSAGE, WHOLESALE_WHATSAPP_MESSAGE } from "@/lib/storefront/wholesale";
import { WholesaleEnquiryForm } from "./WholesaleEnquiryForm";

const pct = (n: number) => `${(n * 100).toFixed(4)}%`;
/** Positions the full logo file so only LOGO_MARK_WINDOW (the hummingbird artwork) shows, as in the header. */
const LOGO_WINDOW_STYLE = {
  width: pct(BRAND_ASSETS.logo.width / W.width),
  height: pct(BRAND_ASSETS.logo.height / W.height),
  left: pct(-W.x / W.width),
  top: pct(-W.y / W.height),
  maxWidth: "none",
} as const;

const FOCUS = "focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-brand-gold";
const PRIMARY = `group inline-flex min-h-12 items-center justify-center gap-2.5 rounded-full bg-brand-black px-6 text-[12px] font-semibold tracking-[0.12em] whitespace-nowrap text-white uppercase transition-[background-color,scale] duration-300 hover:bg-[#3a3833] active:scale-[0.98] motion-reduce:transition-none min-[400px]:px-7 min-[400px]:text-[12.5px] min-[400px]:tracking-[0.14em] ${FOCUS}`;
const SECONDARY = `group inline-flex min-h-12 items-center justify-center gap-2.5 rounded-full border border-brand-gold bg-white/70 px-6 text-[12px] font-semibold tracking-[0.12em] whitespace-nowrap text-brand-black uppercase transition-[background-color,scale] duration-300 hover:bg-brand-ivory active:scale-[0.98] motion-reduce:transition-none min-[400px]:px-7 min-[400px]:text-[12.5px] min-[400px]:tracking-[0.14em] ${FOCUS}`;

/** WhatsApp's glyph (identifies the channel the buttons open). */
export function WhatsAppIcon({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" fill="currentColor" className={className}>
      <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 0 1-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 0 1-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 0 1 2.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0 0 12.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 0 0 5.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 0 0-3.48-8.413Z" />
    </svg>
  );
}

function WhatsAppLink({ message, className, children }: { message: string; className: string; children: ReactNode }) {
  return (
    <a href={whatsappHref(message)} target="_blank" rel="noopener noreferrer" className={className} data-wholesale-whatsapp>
      <WhatsAppIcon className="size-[18px] shrink-0" />
      {children}
      <span className="sr-only"> (opens WhatsApp in a new tab)</span>
    </a>
  );
}

/** Eyebrow between gold hairlines (the site's section style). */
function Eyebrow({ children, center = false }: { children: ReactNode; center?: boolean }) {
  return (
    <p className={`flex items-center gap-2.5 text-[10.5px] font-semibold tracking-[0.2em] whitespace-nowrap text-[#7a5a2b] uppercase min-[400px]:gap-3 min-[400px]:text-[11px] min-[400px]:tracking-[0.28em] sm:text-[12px] sm:tracking-[0.32em] ${center ? "justify-center" : ""}`}>
      <span aria-hidden="true" className="h-px w-5 shrink-0 bg-brand-gold/70 min-[400px]:w-8 sm:w-12" />
      {children}
      {center ? <span aria-hidden="true" className="h-px w-5 shrink-0 bg-brand-gold/70 min-[400px]:w-8 sm:w-12" /> : null}
    </p>
  );
}

/**
 * The collection image from the Media Library (Admin → Collections Menu →
 * image), shown whole at its own shape: never cropped or stretched. Its
 * width and height come from the file itself, so the space is reserved before
 * it loads (no layout shift). Before an image is chosen, a quiet branded panel.
 */
function HeroImage({ image }: { image?: { src: string; alt: string; aspect?: number } }) {
  const frame = "rounded-[26px] bg-brand-ivory p-2 shadow-[0_1px_2px_rgba(23,23,23,0.04),0_26px_60px_-34px_rgba(60,45,20,0.5)] ring-1 ring-brand-gold/35 sm:p-3";
  if (!image) {
    return (
      <div className={frame} data-wholesale-image="placeholder">
        <div className="relative flex aspect-[3/2] flex-col items-center justify-center overflow-hidden rounded-[19px] bg-gradient-to-br from-brand-cream via-brand-ivory to-brand-cream ring-1 ring-brand-gold/15">
          {/* The hummingbird artwork only, through the header's window onto the logo file (its old wordmark stays out of view). */}
          <span className="relative block h-[42%] overflow-hidden" style={{ aspectRatio: `${W.width} / ${W.height}` }}>
            <Image src={getAssetUrl(BRAND_ASSETS.logo.key)} alt="" width={BRAND_ASSETS.logo.width} height={BRAND_ASSETS.logo.height} sizes="(min-width: 1024px) 240px, 160px" className="absolute mix-blend-multiply" style={LOGO_WINDOW_STYLE} />
          </span>
          <span aria-hidden="true" className="mt-4 h-px w-14 bg-brand-gold/70" />
          <span className="mt-3 font-serif text-[17px] font-semibold tracking-[0.02em] text-brand-black/80 sm:text-[20px]">{STORE_NAME}</span>
        </div>
      </div>
    );
  }
  // Known shape: its own aspect ratio. Unknown (file not readable yet): a 3:2 frame, shown whole (contain).
  const width = 1600;
  const height = Math.round(width / (image.aspect && Number.isFinite(image.aspect) && image.aspect > 0 ? image.aspect : 1.5));
  return (
    <figure className={frame} data-wholesale-image="media">
      <Image
        src={image.src}
        alt={image.alt}
        width={width}
        height={height}
        priority
        quality={85}
        sizes="(min-width: 1280px) 640px, (min-width: 1024px) 52vw, calc(100vw - 48px)"
        className="block h-auto max-h-[78vh] w-full rounded-[19px] bg-brand-cream object-contain"
      />
    </figure>
  );
}

const KIND_LABEL: Record<WholesaleDocumentKind, string> = {
  infrastructure: "Infrastructure",
  certificate: "Certificate",
  "business-document": "Business documentation",
  operations: "Operations",
};

function DocumentCard({ doc }: { doc: WholesaleDocument }) {
  return (
    <li>
      <figure className="flex h-full flex-col overflow-hidden rounded-[20px] border border-brand-gold/25 bg-white shadow-[0_16px_34px_-24px_rgba(60,45,20,0.35)]">
        <div className="relative aspect-[4/3] bg-brand-cream">
          <Image src={getAssetUrl(doc.imageKey)} alt={doc.imageAlt} fill sizes="(min-width: 1024px) 400px, (min-width: 640px) 45vw, 92vw" className="object-contain" />
        </div>
        <figcaption className="p-5">
          <span className="text-[11px] font-semibold tracking-[0.2em] text-[#7a5a2b] uppercase">{KIND_LABEL[doc.kind]}</span>
          <span className="mt-1.5 block font-serif text-[20px] leading-snug font-semibold text-brand-black">{doc.title}</span>
          {doc.description ? <span className="mt-1.5 block text-[14px] leading-relaxed text-brand-text/75">{doc.description}</span> : null}
        </figcaption>
      </figure>
    </li>
  );
}

const PARTNERSHIP_TOPICS = [
  "Direct wholesale enquiries",
  "Bulk order discussions",
  "Business partnership enquiries",
  "Product and pricing discussions",
  "Custom requirements, subject to availability",
] as const;

/**
 * Fragrance Oils Wholesale: a business enquiry landing page for the wholesale
 * collection (Admin → Collections Menu; see isWholesaleCollection). Server
 * Component; only the enquiry form ships client JavaScript.
 *
 *   1. Hero: heading, subtitle, introduction, WhatsApp and partnership CTAs,
 *      and the collection image from the Media Library (never cropped).
 *   2. The collection's products, when it has any.
 *   3. Quality & Infrastructure: only verified documents
 *      (src/data/wholesale-documents.ts); otherwise "Documentation available
 *      on request". No claims are made.
 *   4. Wholesale & Business Partnerships: topics, WhatsApp card, enquiry form.
 *
 * Every WhatsApp link uses the store's configured number (src/data/store.ts).
 */
export function WholesaleLanding({
  collection,
  products,
  imageAspect,
  documents = verifiedWholesaleDocuments(),
}: {
  collection: Pick<NavCollection, "slug" | "name" | "imageKey" | "imageAlt">;
  products: readonly ProductCardData[];
  /** Width ÷ height of the collection image, when known. */
  imageAspect?: number;
  documents?: readonly WholesaleDocument[];
}) {
  const image = collection.imageKey
    ? { src: getAssetUrl(collection.imageKey), alt: collection.imageAlt?.trim() || `${collection.name}: Luftansa Fragrances fragrance oils`, aspect: imageAspect }
    : undefined;

  return (
    <PageFrame>
      <div data-collection-page={collection.slug} data-wholesale-page>
        <Breadcrumbs crumbs={[{ label: collection.name }]} />

        {/* 1. Hero: text and image side by side from lg; stacked (text first) below. */}
        <section aria-labelledby="wholesale-heading" className="mt-8 grid grid-cols-1 items-center gap-10 sm:mt-10 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] lg:gap-14 xl:gap-16">
          <div className="max-w-xl lg:max-w-none">
            <Eyebrow>Wholesale &amp; Bulk Supply</Eyebrow>
            <h1 id="wholesale-heading" className="mt-4 font-serif text-[38px] leading-[1.05] font-semibold tracking-[-0.01em] text-balance text-brand-black italic min-[400px]:text-[44px] sm:text-[54px] xl:text-[60px]">
              {collection.name}
            </h1>
            <p className="mt-5 font-serif text-[20px] leading-snug font-medium text-pretty text-brand-black/90 sm:text-[23px]">
              Premium Fragrance Oils for Businesses, Manufacturers &amp; Wholesale Partners.
            </p>
            <span aria-hidden="true" className="mt-5 block h-[2px] w-12 bg-brand-gold" />
            <p className="mt-5 text-[15px] leading-relaxed text-pretty text-brand-text/80 sm:text-[16.5px]">
              Discover quality fragrance oils crafted for diverse applications. We welcome wholesale enquiries, bulk purchasing discussions and long-term business partnerships.
            </p>
            <div className="mt-8 flex flex-col gap-3 min-[480px]:flex-row min-[480px]:flex-wrap">
              <WhatsAppLink message={WHOLESALE_WHATSAPP_MESSAGE} className={PRIMARY}>
                Enquire on WhatsApp
              </WhatsAppLink>
              <a href="#wholesale-enquiry" className={SECONDARY} data-wholesale-partnership-cta>
                Discuss Wholesale Partnership
                <ArrowDown aria-hidden="true" className="size-4 transition-transform duration-300 group-hover:translate-y-0.5 motion-reduce:transition-none" strokeWidth={1.75} />
              </a>
            </div>
          </div>
          <HeroImage image={image} />
        </section>

        {/* 2. The collection's products (Admin → Collections Menu), when it has any. */}
        {products.length ? (
          <section aria-labelledby="wholesale-products" className="mt-20 sm:mt-24">
            <div className="text-center">
              <Eyebrow center>Our range</Eyebrow>
              <h2 id="wholesale-products" className="mt-3 font-serif text-[32px] leading-tight font-semibold text-brand-black sm:text-[40px]">
                Fragrance Oils
              </h2>
            </div>
            <ProductGrid products={products} label={collection.name} />
          </section>
        ) : null}

        {/* 3. Quality & Infrastructure: verified documents only. */}
        <section aria-labelledby="wholesale-quality" className="mt-20 rounded-[28px] border border-brand-gold/25 bg-brand-ivory px-5 py-12 sm:mt-24 sm:px-10 sm:py-16 lg:px-14" data-wholesale-quality>
          <div className="mx-auto max-w-2xl text-center">
            <Eyebrow center>
              <span id="wholesale-quality">Quality &amp; Infrastructure</span>
            </Eyebrow>
            <h2 className="mt-3 font-serif text-[30px] leading-tight font-semibold text-balance text-brand-black sm:text-[40px]">Built on Quality, Consistency &amp; Care</h2>
            <p className="mt-4 text-[15px] leading-relaxed text-pretty text-brand-text/75 sm:text-[16px]">
              We focus on quality-driven processes, reliable infrastructure and careful handling to support our fragrance oil wholesale partnerships.
            </p>
          </div>
          {documents.length ? (
            <ul className="mt-10 grid grid-cols-1 gap-5 sm:grid-cols-2 sm:gap-6 lg:grid-cols-3" aria-label="Facilities and documentation" data-wholesale-documents>
              {documents.map((d) => (
                <DocumentCard key={d.imageKey} doc={d} />
              ))}
            </ul>
          ) : (
            <div className="mx-auto mt-10 flex max-w-xl flex-col items-center rounded-[22px] border border-dashed border-brand-gold/50 bg-white/70 px-6 py-9 text-center" data-wholesale-documents-on-request>
              <span className="inline-flex size-12 items-center justify-center rounded-full bg-brand-cream text-[#7a5a2b] ring-1 ring-brand-gold/40">
                <FileText aria-hidden="true" className="size-5" strokeWidth={1.5} />
              </span>
              <p className="mt-4 font-serif text-[22px] leading-snug font-semibold text-brand-black">Documentation available on request</p>
              <p className="mt-2 text-[14.5px] leading-relaxed text-pretty text-brand-text/70">Wholesale partners can ask our team for details of our facilities and relevant business documentation.</p>
              <WhatsAppLink message={WHOLESALE_DOCUMENTS_MESSAGE} className={`${SECONDARY} mt-6`}>
                Request on WhatsApp
              </WhatsAppLink>
            </div>
          )}
        </section>

        {/* 4. Wholesale & Business Partnerships: topics + WhatsApp card, and the enquiry form. */}
        <section aria-labelledby="wholesale-partnerships" className="mt-20 scroll-mt-6 sm:mt-24" id="wholesale-enquiry">
          <div className="grid grid-cols-1 gap-10 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] lg:gap-14 xl:gap-16">
            <div>
              <Eyebrow>Work with us</Eyebrow>
              <h2 id="wholesale-partnerships" className="mt-3 font-serif text-[32px] leading-tight font-semibold text-balance text-brand-black sm:text-[40px]">
                Wholesale &amp; Business Partnerships
              </h2>
              <p className="mt-4 text-[15px] leading-relaxed text-pretty text-brand-text/80 sm:text-[16px]">
                Looking for a reliable fragrance oil supply partner? Connect with our team to discuss bulk requirements, product availability, pricing and long-term business opportunities.
              </p>
              <ul className="mt-7 space-y-3.5" aria-label="What you can discuss with us">
                {PARTNERSHIP_TOPICS.map((t) => (
                  <li key={t} className="flex items-start gap-3 text-[15px] text-brand-black">
                    <span className="mt-0.5 inline-flex size-6 shrink-0 items-center justify-center rounded-full bg-brand-gold/15 text-[#7a5a2b] ring-1 ring-brand-gold/40">
                      <Check aria-hidden="true" className="size-3.5" strokeWidth={2.25} />
                    </span>
                    {t}
                  </li>
                ))}
              </ul>

              {/* Prominent WhatsApp card. */}
              <div className="mt-9 rounded-[24px] bg-brand-black p-6 text-white shadow-[0_24px_50px_-30px_rgba(23,23,23,0.7)] sm:p-8" data-wholesale-whatsapp-card>
                <div className="flex items-center gap-4">
                  <span className="inline-flex size-12 shrink-0 items-center justify-center rounded-full bg-[#25D366] text-white">
                    <WhatsAppIcon className="size-6" />
                  </span>
                  <div className="min-w-0">
                    <h3 className="font-serif text-[23px] leading-tight font-semibold sm:text-[26px]">Chat with Our Wholesale Team</h3>
                    <p className="mt-1 text-[14px] leading-relaxed text-white/70">Discuss your requirements directly with us.</p>
                  </div>
                </div>
                <WhatsAppLink
                  message={WHOLESALE_WHATSAPP_MESSAGE}
                  className={`group mt-6 inline-flex min-h-12 w-full items-center justify-center gap-2.5 rounded-full bg-brand-gold px-7 text-[12.5px] font-semibold tracking-[0.14em] text-brand-black uppercase transition-[background-color,scale] duration-300 hover:bg-[#d4b77d] active:scale-[0.98] motion-reduce:transition-none sm:w-auto focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-white`}
                >
                  Enquire on WhatsApp
                </WhatsAppLink>
              </div>
            </div>

            <div className="rounded-[24px] border border-brand-gold/30 bg-brand-ivory p-5 shadow-[0_18px_40px_-30px_rgba(60,45,20,0.45)] sm:p-8" data-wholesale-form-card>
              <div className="flex items-center gap-3">
                <MessageCircle aria-hidden="true" className="size-5 text-[#7a5a2b]" strokeWidth={1.6} />
                <h3 className="font-serif text-[26px] leading-tight font-semibold text-brand-black sm:text-[30px]">Wholesale Enquiry</h3>
              </div>
              <p className="mt-2 mb-6 text-[14.5px] leading-relaxed text-brand-text/75">Tell us about your business and requirements, and our team will get back to you.</p>
              <WholesaleEnquiryForm />
            </div>
          </div>
        </section>
      </div>
    </PageFrame>
  );
}
