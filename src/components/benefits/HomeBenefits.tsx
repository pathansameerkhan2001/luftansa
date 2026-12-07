import { BenefitsStrip, DEFAULT_BENEFITS } from "./BenefitsStrip";

/** Homepage benefits strip: Trusted Brand, Long Lasting, Premium Quality, Perfect for Gifting. */
export function HomeBenefits() {
  return <BenefitsStrip items={DEFAULT_BENEFITS} />;
}
