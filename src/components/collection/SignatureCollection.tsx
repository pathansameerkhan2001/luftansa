import { Reveal } from "@/components/motion/Reveal";
import { REVEAL_CHILD, REVEAL_LINE } from "@/components/motion/reveal-classes";
import { selectSignature } from "@/lib/storefront/collections";
import { getActiveStorefrontProducts, toStorefrontCardData } from "@/lib/storefront/products";
import { ProductCard, type ProductCardData } from "./ProductCard";

/**
 * "Our Collection: Signature Fragrances" (Server Component).
 * Active DynamoDB products placed in the "signature" collection (admin-managed).
 */
export async function SignatureCollection() {
  const allActive = await getActiveStorefrontProducts();
  const products: ProductCardData[] = selectSignature(allActive).map(toStorefrontCardData);

  if (products.length === 0) return null;

  return (
    <section aria-labelledby="signature-heading" className="bg-brand-cream">
      <div className="mx-auto max-w-7xl px-4 py-14 sm:px-8 sm:py-20 lg:py-24">
        <Reveal as="header" self={false} className="mx-auto max-w-2xl text-center">
          <p className={`${REVEAL_CHILD} flex items-center justify-center gap-4 text-[11px] font-medium uppercase tracking-[0.32em] text-brand-black sm:gap-6 sm:text-[13px] sm:tracking-[0.36em]`}>
            <span aria-hidden="true" className={`h-px w-10 bg-brand-gold/70 sm:w-24 ${REVEAL_LINE}`} />
            Our Collection
            <span aria-hidden="true" className={`h-px w-10 bg-brand-gold/70 sm:w-24 ${REVEAL_LINE}`} />
          </p>
          <h2
            id="signature-heading"
            className={`${REVEAL_CHILD} delay-100 mt-3 font-serif text-[40px] leading-[1.08] font-semibold italic tracking-[-0.01em] text-brand-black min-[400px]:text-[44px] sm:mt-4 sm:text-[56px] lg:text-[64px]`}
          >
            Signature Fragrances
          </h2>
          <p className={`${REVEAL_CHILD} delay-200 mx-auto mt-4 max-w-xl text-[15px] leading-relaxed text-pretty text-brand-text/80 sm:text-[17px]`}>
            Discover our curated collection of premium perfumes, crafted for every mood and occasion.
          </p>
        </Reveal>

        <ul className="mt-10 grid grid-cols-1 gap-5 sm:mt-14 sm:grid-cols-2 sm:gap-6 lg:grid-cols-3 lg:gap-7">
          {products.map((product, i) => (
            <Reveal as="li" key={product.slug} className="mx-auto w-full max-w-[440px] sm:max-w-none" delayMs={(i % 3) * 110}>
              <ProductCard product={product} />
            </Reveal>
          ))}
        </ul>
      </div>
    </section>
  );
}
