/**
 * Fragrance Oils Wholesale page: pure helpers (no JSX, no server-only code),
 * shared by the page, its enquiry form and the tests.
 *
 * The wholesale collection itself is an ordinary collection in Admin →
 * Collections Menu (name, web address, image from the Media Library). It gets
 * the wholesale landing page instead of the plain product listing when its
 * name or web address contains "wholesale"; every other collection page is
 * unchanged.
 */

/** Whether a collection gets the wholesale landing page (pure). */
export function isWholesaleCollection(c: { slug: string; name: string }): boolean {
  return /wholesale/i.test(c.slug) || /wholesale/i.test(c.name);
}

/** Prefilled WhatsApp message of the wholesale page's direct contact buttons (as supplied by Luftansa). */
export const WHOLESALE_WHATSAPP_MESSAGE =
  "Hello Luftansa Fragrances, I am interested in your wholesale fragrance oils. Please share product details, bulk pricing and partnership information.";

/** Prefilled WhatsApp message for asking about documentation (no claims are made on the page). */
export const WHOLESALE_DOCUMENTS_MESSAGE =
  "Hello Luftansa Fragrances, I am interested in your wholesale fragrance oils. Could you please share your quality and business documentation?";

export interface WholesaleEnquiry {
  name: string;
  businessName: string;
  whatsapp: string;
  email: string;
  quantity: string;
  message: string;
}

export type WholesaleEnquiryField = keyof WholesaleEnquiry;

export const WHOLESALE_LIMITS: Record<WholesaleEnquiryField, number> = {
  name: 80,
  businessName: 120,
  whatsapp: 20,
  email: 120,
  quantity: 80,
  message: 1000,
};

/** 10 to 15 digits once spaces, dashes, brackets and a leading + are removed (Indian and international numbers). */
const PHONE = /^\+?[\d\s\-()]{10,20}$/;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/**
 * Field errors for an enquiry (pure); empty when it can be sent. Email is
 * optional (the reply comes on WhatsApp); everything else is required.
 */
export function validateWholesaleEnquiry(e: WholesaleEnquiry): Partial<Record<WholesaleEnquiryField, string>> {
  const errors: Partial<Record<WholesaleEnquiryField, string>> = {};
  const t = (k: WholesaleEnquiryField) => e[k].trim();
  if (!t("name")) errors.name = "Please enter your name.";
  if (!t("businessName")) errors.businessName = "Please enter your business name.";
  const digits = t("whatsapp").replace(/\D/g, "");
  if (!t("whatsapp")) errors.whatsapp = "Please enter your WhatsApp number.";
  else if (!PHONE.test(t("whatsapp")) || digits.length < 10 || digits.length > 15) errors.whatsapp = "Please enter a valid WhatsApp number, e.g. +91 98765 43210.";
  if (t("email") && !EMAIL.test(t("email"))) errors.email = "Please enter a valid email address, or leave it empty.";
  if (!t("quantity")) errors.quantity = "Please tell us the quantity you need.";
  if (!t("message")) errors.message = "Please describe your requirements.";
  for (const k of Object.keys(WHOLESALE_LIMITS) as WholesaleEnquiryField[]) {
    if (!errors[k] && t(k).length > WHOLESALE_LIMITS[k]) errors[k] = `Please keep this under ${WHOLESALE_LIMITS[k]} characters.`;
  }
  return errors;
}

/** The enquiry as a WhatsApp message to Luftansa (pure). */
export function composeWholesaleEnquiry(e: WholesaleEnquiry): string {
  const line = (label: string, value: string) => (value.trim() ? [`${label}: ${value.trim()}`] : []);
  return [
    "Hello Luftansa Fragrances, I would like to make a wholesale fragrance oil enquiry.",
    "",
    ...line("Name", e.name),
    ...line("Business name", e.businessName),
    ...line("WhatsApp number", e.whatsapp),
    ...line("Email", e.email),
    ...line("Required quantity", e.quantity),
    "",
    e.message.trim(),
  ]
    .join("\n")
    .trim();
}
