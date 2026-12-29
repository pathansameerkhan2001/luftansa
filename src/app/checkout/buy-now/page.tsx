import type { Metadata } from "next";
import { CheckoutView } from "@/components/checkout/CheckoutView";
import { Breadcrumbs, PageFrame, PageHeader } from "@/components/layout/PageHeader";
import { STORE_NAME } from "@/data/store";

export const metadata: Metadata = {
  title: `Checkout | ${STORE_NAME}`,
  robots: { index: false, follow: false },
};

/** /checkout/buy-now: the same checkout for the one product chosen with "Buy now"; the shopping bag is not involved. */
export default function BuyNowCheckoutPage() {
  return (
    <PageFrame width="max-w-6xl">
      <Breadcrumbs crumbs={[{ label: "Checkout" }]} />
      <PageHeader eyebrow="Secure checkout" title="Checkout" intro="Free delivery on all orders. Pay securely online with UPI, debit and credit cards or netbanking." />
      <CheckoutView source="buy-now" />
    </PageFrame>
  );
}
