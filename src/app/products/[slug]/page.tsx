import type { Metadata } from "next";
import { BotanicalBranch } from "@/components/motion/BotanicalBranch";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cache } from "react";
import { DeliveryInfo } from "@/components/product/DeliveryInfo";
import { FragranceRitual } from "@/components/product/FragranceRitual";
import { ProductGallery } from "@/components/product/ProductGallery";
import { ProductInfoSections } from "@/components/product/ProductInfoSections";
import { ProblemSolution } from "@/components/product/ProblemSolution";
import { ProductPurchase } from "@/components/product/ProductPurchase";
import { RelatedFragrances } from "@/components/product/RelatedFragrances";
import { SocialPanel, type SocialAssistLinks } from "@/components/product/SocialAssist";
import { TrustTagsSection } from "@/components/product/TrustTags";
import type { ProductDetailData } from "@/components/product/types";
import { SOCIAL_LINKS, STORE_NAME, whatsappHref } from "@/data/store";
import { FORMAT_LABEL, SECTION_LABEL, SECTION_ROUTE } from "@/lib/catalogue/product-format";
import { loadPublished } from "@/lib/cms/loader";
import { REELS_SECTION_MODULE } from "@/lib/cms/modules/reels";
import { PRODUCT_PAGE_DEFAULT, PRODUCT_PAGE_MODULE, resolveProductPage } from "@/lib/cms/modules/product-page";
import { resolveTrustTags, TRUST_TAGS_DEFAULT, TRUST_TAGS_MODULE, toTrustTagsView } from "@/lib/cms/modules/trust-tags";
import { selectRelated } from "@/lib/storefront/collections";
import { productJsonLd, productMetaDescription } from "@/lib/storefront/product-seo";
import { fragranceAssistanceMessage, resolveInstagramProfileUrl } from "@/lib/storefront/social-links";
import {
  getActiveStorefrontProductBySlug,
  getActiveStorefrontProducts,
  toStorefrontCardData,
  type UnifiedStorefrontProduct,
} from "@/lib/storefront/products";

// Products added later in the admin are rendered on demand.
export const dynamicParams = true;
// Refreshed on demand after admin writes (revalidateStorefront); hourly safety net.
export const revalidate = 3600;

// One lookup per request, shared by generateMetadata and the page.
const getProduct = cache(getActiveStorefrontProductBySlug);

export async function generateStaticParams() {
  const products = await getActiveStorefrontProducts();
  return products.map((p) => ({ slug: p.slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const product = await getProduct(slug);
  if (!product) return { title: `Fragrance not found | ${STORE_NAME}`, robots: { index: false } };
  const title = `${product.displayName} | ${STORE_NAME}`;
  const description = productMetaDescription({ ...product, name: product.displayName, category: product.format === "other" ? product.category : FORMAT_LABEL[product.format] });
  // Relative /media/... URLs are resolved against the site's domain by Next.js.
  // Without a product photograph the site-wide logo image (src/app/opengraph-image.jpg) is used.
  const ogImage = product.mainImage;
  return {
    title,
    description,
    openGraph: {
      title,
      description,
      type: "website",
      siteName: STORE_NAME,
      // A page-level openGraph replaces the site's, so the logo image is repeated when there is no photo.
      images: ogImage ? [{ url: ogImage.src, alt: ogImage.alt }] : [{ url: "/opengraph-image.jpg", width: 1200, height: 630, alt: `${STORE_NAME} logo` }],
    },
  };
}

/** Builds the detail view model from the unified product */
function toDetailData(product: UnifiedStorefrontProduct): ProductDetailData {
  // Main image first; gallery images follow (duplicates of the main image skipped).
  const images = [product.mainImage, ...product.galleryImages]
    .filter((img): img is { src: string; alt: string; objectPosition?: string } => Boolean(img))
    .filter((img, i, all) => all.findIndex((o) => o.src === img.src) === i);

  return {
    slug: product.slug,
    // "Black Velvet Roll-On": used for the heading, image alt text and the WhatsApp order.
    name: product.displayName,
    // The product page eyebrow and breadcrumb show the section format (Perfume / Roll-On).
    category: product.format === "other" ? product.category : FORMAT_LABEL[product.format],
    description: product.description,
    concentration: product.concentration,
    gender: product.gender,
    hasNotes: product.hasNotes,
    options: product.options,
    images,
    keywords: product.keywords,
    fragranceNotes: product.notes,
    notes: {
      top: product.notes.top.map((n) => n.name).join(" · ") || undefined,
      heart: product.notes.heart.map((n) => n.name).join(" · ") || undefined,
      base: product.notes.base.map((n) => n.name).join(" · ") || undefined,
    },
  };
}

export default async function ProductPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const product = await getProduct(slug);
  if (!product) notFound();

  const data = toDetailData(product);
  // Related products stay within the same section (Perfumes with Perfumes, Roll-Ons with Roll-Ons).
  const sameSection = (await getActiveStorefrontProducts()).filter((p) => p.format === product.format);
  const related = selectRelated(sameSection, product, 4).map(toStorefrontCardData);
  // Global quality tags: never product data, so every product (new, imported, Perfume or Roll-On) shows them.
  const [trustTags, display, reelsSection] = await Promise.all([
    loadPublished(TRUST_TAGS_MODULE, [TRUST_TAGS_DEFAULT]).then(resolveTrustTags, () => toTrustTagsView(TRUST_TAGS_DEFAULT)),
    // Optional accordions (Description, FAQ): hidden unless switched on in Admin → Product Page Sections.
    loadPublished(PRODUCT_PAGE_MODULE, [PRODUCT_PAGE_DEFAULT]).then(resolveProductPage, () => PRODUCT_PAGE_DEFAULT),
    // Only for the Instagram profile link saved in Admin → Instagram Reels (none → no Instagram button).
    loadPublished(REELS_SECTION_MODULE, []).catch(() => null),
  ]);
  // Confirmed links only: the store's WhatsApp number and a configured Instagram profile.
  const socialLinks: SocialAssistLinks = {
    whatsapp: whatsappHref(fragranceAssistanceMessage(data.name)),
    instagram: resolveInstagramProfileUrl(SOCIAL_LINKS.instagram, reelsSection),
  };
  const section = product.format === "other" ? null : product.format;
  const seoProduct = { ...product, name: product.displayName, category: data.category };

  return (
    <main className="bg-brand-ivory">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: productJsonLd(seoProduct, data.images) }} />

      <div className="mx-auto max-w-[1320px] px-4 pt-5 pb-14 sm:px-8 sm:pt-8 sm:pb-20">
        <nav aria-label="Breadcrumb" className="text-[12.5px] text-brand-text/65">
          <ol className="flex flex-wrap items-center gap-1.5">
            <li>
              <Link href="/" className="hover:text-brand-black hover:underline">
                Home
              </Link>
            </li>
            <li aria-hidden="true">/</li>
            <li>
              {section ? (
                <Link href={SECTION_ROUTE[section]} className="hover:text-brand-black hover:underline">
                  {SECTION_LABEL[section]}
                </Link>
              ) : (
                data.category
              )}
            </li>
            <li aria-hidden="true">/</li>
            <li aria-current="page" className="text-brand-black">
              {data.name}
            </li>
          </ol>
        </nav>

        {/* ~55% gallery / ~45% information on desktop; stacked (image first) below lg. */}
        <div className="relative mt-5 grid grid-cols-1 gap-8 sm:mt-6 lg:grid-cols-[minmax(0,55fr)_minmax(0,45fr)] lg:gap-12 xl:gap-16">
          {/*
            The hummingbird's branch on the photograph's top-left corner (low enough that the perched bird stays on
            the photo, clear of the breadcrumb). Desktop: placed in the grid, not in the sticky gallery, so the
            bird and its branch always move together; drawn above the (positioned) gallery that follows it.
          */}
          <BotanicalBranch variant="sprig" className="top-20 left-1 z-[5] hidden lg:block" />
          {/* Stacked (below lg): the gallery is capped at 600px wide and centred, so the
              order controls stay close on tablets. */}
          {/* The hummingbird visits the photograph (hovering inside its top-right corner, over the image). */}
          <div className="relative mx-auto w-full max-w-[600px] min-w-0 lg:sticky lg:top-6 lg:max-w-none lg:self-start" data-hb-visit="inside-top-right" data-hb-product={data.slug}>
            <ProductGallery name={data.name} images={data.images} />
            <BotanicalBranch variant="sprig" className="top-16 left-1 sm:top-20 lg:hidden" />
          </div>
          {/* Name, price, sizes, order button: the hummingbird keeps clear of all of it. */}
          <div className="min-w-0" data-hb-avoid>
            <ProductPurchase product={data} />
            <div className="mt-6">
              <DeliveryInfo productName={data.name} />
            </div>
            <div className="mt-8">
              <ProductInfoSections product={data} display={display} />
            </div>
          </div>
        </div>
      </div>

      <TrustTagsSection tags={trustTags} />
      {/* The gallery's first photo: same /media file, so the browser reuses it (no extra download). */}
      <ProblemSolution name={data.name} image={data.images[0]} />
      <FragranceRitual links={socialLinks} />
      <RelatedFragrances products={related} />
      <SocialPanel {...socialLinks} />
      {/* Sticky mobile purchase bar hides once this point is reached (so it never covers the footer). */}
      <div id="pdp-end" aria-hidden="true" className="h-px" />
    </main>
  );
}
