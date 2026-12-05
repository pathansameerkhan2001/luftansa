import type { Metadata } from "next";
import { CheckoutView } from "@/components/checkout/CheckoutView";
import { Breadcrumbs, PageFrame, PageHeader } from "@/components/layout/PageHeader";
import { STORE_NAME } from "@/data/store";

export const metadata: Metadata = {
  title: `Checkout | ${STORE_NAME}`,
  robots: { index: false, follow: false },
};

/** /checkout: delivery details, order summary, Pay Online (Razorpay) or Order on WhatsApp. */
export default function CheckoutPage() {
  return (
    <PageFrame width="max-w-6xl">
      <Breadcrumbs crumbs={[{ label: "Shopping Bag", href: "/cart" }, { label: "Checkout" }]} />
      <PageHeader branch={false} eyebrow="Secure checkout" title="Checkout" intro="Free delivery on all orders. Pay securely online, or send your order to our team on WhatsApp." />
      <CheckoutView />
    </PageFrame>
  );
}
