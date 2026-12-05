import type { Metadata } from "next";
import { CartView } from "@/components/cart/CartView";
import { Breadcrumbs, PageFrame, PageHeader } from "@/components/layout/PageHeader";
import { STORE_NAME } from "@/data/store";

export const metadata: Metadata = {
  title: `Shopping Bag | ${STORE_NAME}`,
  robots: { index: false, follow: true },
};

/** /cart: the shopping bag (kept in the browser; prices confirmed by the server). */
export default function CartPage() {
  return (
    <PageFrame width="max-w-6xl">
      <Breadcrumbs crumbs={[{ label: "Shopping Bag" }]} />
      <PageHeader branch={false} eyebrow="Your selection" title="Shopping Bag" />
      <CartView />
    </PageFrame>
  );
}
