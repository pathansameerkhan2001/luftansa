/**
 * Customer policy pages (Shipping, Cancellation & Refund, Returns, Privacy,
 * Terms), each a single CMS record on the existing CMS: Admin → Website →
 * Policy Pages.
 *
 *   - Never published → the default text below.
 *   - Published       → the admin's text.
 *   - Deactivated     → the page is hidden (404) and its footer link removed.
 *
 * Content is plain text only (no markup): sections with a heading and a body.
 * In a body, a blank line starts a new paragraph and lines starting with "- "
 * form a bulleted list.
 *
 * DEFAULT TEXT RULE: the defaults state only how this website actually works
 * (online checkout with Razorpay, ordering on WhatsApp, how orders are
 * confirmed, cancelled and refunded in the order system, confirmed contact
 * details). They make no promises Luftansa has not confirmed: no delivery
 * times or areas, no return period, no cancellation or refund eligibility, no
 * refund timelines and no legal or registration details. Luftansa should
 * complete these pages in the admin (see POLICY_DETAILS_NEEDED) and publish
 * them.
 */
import { z } from "zod";
import { CONTACT, STORE_NAME } from "@/data/store";
import type { CmsModuleDefinition } from "../schemas";

export const POLICY_KEYS = ["shipping", "cancellation", "returns", "privacy", "terms"] as const;
export type PolicyKey = (typeof POLICY_KEYS)[number];

export const POLICY_ROUTE: Record<PolicyKey, string> = {
  shipping: "/shipping-policy",
  cancellation: "/cancellation-and-refund-policy",
  returns: "/return-policy",
  privacy: "/privacy-policy",
  terms: "/terms-and-conditions",
};

export const POLICY_LABEL: Record<PolicyKey, string> = {
  shipping: "Shipping Policy",
  cancellation: "Cancellation & Refund Policy",
  returns: "Return Policy",
  privacy: "Privacy Policy",
  terms: "Terms and Conditions",
};

/** What Luftansa still needs to confirm before each default page is complete (shown in the admin). */
export const POLICY_DETAILS_NEEDED: Record<PolicyKey, readonly string[]> = {
  shipping: ["Where you deliver (all of India, or specific PIN codes or states)", "Whether delivery stays free, or the delivery charges and any free-delivery threshold", "Typical dispatch and delivery times", "Courier partners and whether tracking numbers are shared with customers", "Cash on delivery, if offered", "What happens if a delivery fails or the address is wrong"],
  cancellation: ["Whether customers may cancel an order, and until when (for example before dispatch)", "Whether any cancellation charges apply", "Which situations qualify for a full or partial refund", "How long refunds take to be issued after approval", "How refunds for WhatsApp (offline) payments are paid", "Review by your legal adviser"],
  returns: ["Whether returns, exchanges or replacements are accepted, and for which reasons", "The time limit for reporting a problem (also set it in Admin → Returns)", "Condition requirements (for example unopened, original packaging)", "Who pays return shipping", "Products that cannot be returned (for example opened fragrances), if any"],
  privacy: ["The legal name of the business and a contact for privacy questions (if different)", "How long order and chat details are kept", "Review by your legal adviser"],
  terms: ["The legal name and address of the business (and GSTIN, if you show it)", "Governing law and jurisdiction", "Whether tax invoices are issued, and how customers can get one", "Review by your legal adviser"],
};

const sectionSchema = z
  .object({
    heading: z.string().trim().min(1, "Enter the section heading").max(120, "Heading must be 120 characters or fewer"),
    body: z.string().trim().min(1, "Enter the section text").max(4000, "Section text must be 4000 characters or fewer"),
  })
  .strict();
export type PolicySection = z.infer<typeof sectionSchema>;

export const policyPayloadSchema = z
  .object({
    title: z.string().trim().min(1, "Enter the page title").max(80, "Title must be 80 characters or fewer"),
    intro: z
      .string()
      .trim()
      .max(600, "Introduction must be 600 characters or fewer")
      .optional()
      .transform((v) => (v ? v : undefined)),
    /** "YYYY-MM-DD", shown as "Last updated". Optional. */
    lastUpdated: z
      .string()
      .trim()
      .optional()
      .transform((v) => (v ? v : undefined))
      .refine((v) => v === undefined || (/^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v))), "Use a valid date"),
    sections: z.array(sectionSchema).min(1, "Add at least one section").max(20, "Use 20 sections or fewer"),
  })
  .strict();
// Input type: optional fields may be omitted (parsed payloads satisfy it too).
export type PolicyPayload = z.input<typeof policyPayloadSchema>;

function policyModule(key: PolicyKey) {
  return {
    id: `policy-${key}`,
    label: POLICY_LABEL[key],
    kind: "singleton",
    payload: policyPayloadSchema as unknown as z.ZodType<Record<string, unknown>>,
  } as const satisfies CmsModuleDefinition;
}

export const POLICY_MODULES: Record<PolicyKey, CmsModuleDefinition> = {
  shipping: policyModule("shipping"),
  cancellation: policyModule("cancellation"),
  returns: policyModule("returns"),
  privacy: policyModule("privacy"),
  terms: policyModule("terms"),
};

const contactLine = `WhatsApp or call ${CONTACT.phone}, or email ${CONTACT.email}`;
const orderReference = "your order reference (it starts with LF and is shown on your order confirmation)";

/** The two ways to order, stated the same way on every page. */
const twoWaysToOrder = [
  `- Online orders: you enter your delivery details at checkout and pay securely through Razorpay, the payment gateway used on this website, with the payment methods shown in the Razorpay payment window (such as UPI, cards and net banking).`,
  `- WhatsApp orders: you choose Order on WhatsApp and a message with your order details opens in WhatsApp, addressed to our team at ${CONTACT.phone}. Nothing is charged on this website for a WhatsApp order: our team confirms availability, payment and delivery with you directly.`,
].join("\n");

const receiptParagraph =
  "For orders paid online, a payment receipt is available from your order confirmation page once Razorpay has confirmed your payment. It confirms the payment you made and is not a tax invoice. No online payment receipt is issued for WhatsApp orders, because they are not paid on this website.";

export const POLICY_DEFAULTS: Record<PolicyKey, PolicyPayload> = {
  shipping: {
    title: "Shipping Policy",
    intro: `How delivery works for orders placed with ${STORE_NAME}.`,
    sections: [
      { heading: "Two ways to order", body: `You can order from us in two ways:\n${twoWaysToOrder}` },
      {
        heading: "Delivery address",
        body: "At checkout you enter your name, mobile number, email address and delivery address. The checkout accepts delivery addresses in India, with a 6-digit PIN code. Please check your address carefully before you pay or send your order.",
      },
      {
        heading: "Delivery charges",
        body: "For online orders, delivery charges, if any, are shown in your order summary at checkout before you pay. For WhatsApp orders, our team confirms any delivery charges with you on WhatsApp.",
      },
      {
        heading: "After you order",
        body: "An online order is confirmed once Razorpay confirms your payment to us. A WhatsApp order is confirmed by our team on WhatsApp.\n\nAfter confirmation, our team prepares your order for dispatch and contacts you on the mobile number you gave us with delivery updates.",
      },
      { heading: "Questions about a delivery", body: `For any question about a delivery, please ${contactLine}. Please mention ${orderReference}, or your name and the fragrance you ordered.` },
    ],
  },
  cancellation: {
    title: "Cancellation & Refund Policy",
    intro: "How cancellations and refunds work for orders paid online through Razorpay and for orders placed on WhatsApp.",
    sections: [
      { heading: "Two ways to order", body: `Cancellations and refunds depend on how you ordered:\n${twoWaysToOrder}` },
      {
        heading: "Payments that are not completed",
        body: `If you close the Razorpay payment window, or your payment does not go through, your order is not confirmed and you can try again. If money was debited from your account for a payment that did not complete, please contact us with ${orderReference} so that we can look into it.`,
      },
      {
        heading: "Cancelling an order",
        body: `To ask for an order to be cancelled, please contact us as soon as possible: ${contactLine}. Please mention ${orderReference}. Our team will confirm whether your order can be cancelled.\n\nAn order cannot be cancelled once it has been handed to the courier. If there is a problem with an order you have received, please see our Return Policy.`,
      },
      {
        heading: "Refunds for online payments (Razorpay)",
        body: "If a refund is agreed for an order paid online, it is issued through Razorpay to the payment method used for the order. After a refund is issued, the time it takes to reach your account depends on your bank or payment provider.\n\nYour payment receipt and order details show any amount refunded.",
      },
      {
        heading: "Refunds for WhatsApp orders",
        body: "WhatsApp orders are not paid on this website, so they are not refunded through Razorpay. If a refund is agreed for a WhatsApp order, our team arranges it with you directly.",
      },
      { heading: "Payment receipts", body: receiptParagraph },
      { heading: "Questions", body: `For any question about a cancellation or refund, please ${contactLine}. Please mention ${orderReference}.` },
    ],
  },
  returns: {
    title: "Return Policy",
    intro: "What to do if something is not right with your order.",
    sections: [
      {
        heading: "If something is wrong with your order",
        body: `If your order arrives damaged, incomplete or different from what you ordered, please contact us as soon as possible: ${contactLine}.\n\nPlease include:\n- ${orderReference}, or your name and the fragrance you ordered\n- photographs of the product and its packaging`,
      },
      { heading: "Before returning a product", body: "Please contact our team before sending any product back, so we can tell you how to proceed. Every return request is reviewed by our team." },
      {
        heading: "Refunds after a return",
        body: "If a refund is agreed after a return, it is paid as described in our Cancellation & Refund Policy: through Razorpay to the original payment method for orders paid online, and arranged directly by our team for WhatsApp orders.",
      },
    ],
  },
  privacy: {
    title: "Privacy Policy",
    intro: `How ${STORE_NAME} handles your information on this website.`,
    sections: [
      {
        heading: "Browsing and your shopping bag",
        body: "You can browse, fill your shopping bag and check out without creating an account. Your shopping bag is saved in your own browser on your device, not on our servers, until you place an order.\n\nThis website does not use advertising or analytics trackers and does not set cookies for shoppers. Like any website, our hosting provider processes technical information such as your IP address and browser type to deliver pages securely.",
      },
      {
        heading: "When you place an order",
        body: "At checkout we ask for your name, mobile number, email address and delivery address. We keep them with your order and use them to process, deliver and support your order, and to contact you about it.\n\nTo deliver your order, we share your name, delivery address and mobile number with the courier that delivers it.",
      },
      {
        heading: "Online payments",
        body: "Online payments are processed by Razorpay. You enter your payment details in Razorpay's secure payment window: we do not receive or store your card number, card security code, UPI PIN or banking passwords. Your name, email address and mobile number are passed to Razorpay to prefill the payment window. Razorpay tells us whether your payment succeeded, with its payment reference and the payment method used.\n\nRazorpay's own privacy policy applies to the information you give in its payment window.",
      },
      {
        heading: "WhatsApp, phone and email",
        body: "When you order or contact us on WhatsApp, by phone or by email, we receive the details you choose to share, such as your name, phone number, delivery address and order. We use them to reply to you and to process your order.\n\nMessages sent on WhatsApp are also subject to WhatsApp's own privacy policy.",
      },
      { heading: "Questions", body: `For any question about your information, please ${contactLine}.` },
    ],
  },
  terms: {
    title: "Terms and Conditions",
    intro: `The terms for using this website and ordering from ${STORE_NAME}.`,
    sections: [
      { heading: "Ordering", body: `You can order from us in two ways:\n${twoWaysToOrder}` },
      {
        heading: "Prices and availability",
        body: "Prices are shown in Indian Rupees (INR). For online orders, the amount you pay is calculated from our current catalogue and shown in your order summary before you pay. For WhatsApp orders, the price of your order is confirmed with you on WhatsApp.\n\nProducts are subject to availability, and the quantity of each product per order may be limited.",
      },
      {
        heading: "Order confirmation",
        body: "An online order is confirmed only after Razorpay confirms your payment to us; closing the payment window or an unsuccessful payment does not confirm an order. A WhatsApp order is confirmed by our team on WhatsApp.",
      },
      { heading: "Payment receipts", body: receiptParagraph },
      {
        heading: "Cancellations, refunds and returns",
        body: "Cancellations and refunds are described in our Cancellation & Refund Policy, and problems with a delivered order in our Return Policy.",
      },
      { heading: "Website content", body: `The Luftansa name, logo, photographs and text on this website belong to ${STORE_NAME} and may not be reused without permission.` },
      { heading: "Contact", body: `For any question about these terms, please ${contactLine}. Our address is ${CONTACT.addressLines.join(" ")}` },
    ],
  },
};

/* ------------------------------------------------------------ rendering --- */

export type PolicyBlock = { kind: "p"; text: string } | { kind: "ul"; items: string[] };

/** Plain-text body → paragraphs and bulleted lists (pure; never markup). */
export function toPolicyBlocks(body: string): PolicyBlock[] {
  const blocks: PolicyBlock[] = [];
  for (const chunk of body.replace(/\r\n?/g, "\n").split(/\n\s*\n/)) {
    let para: string[] = [];
    let list: string[] = [];
    const flushPara = () => {
      if (para.length) blocks.push({ kind: "p", text: para.join(" ") });
      para = [];
    };
    const flushList = () => {
      if (list.length) blocks.push({ kind: "ul", items: list });
      list = [];
    };
    for (const raw of chunk.split("\n")) {
      const line = raw.trim();
      if (!line) continue;
      const bullet = /^[-•*]\s+(.*)$/.exec(line);
      if (bullet) {
        flushPara();
        list.push(bullet[1]);
      } else {
        flushList();
        para.push(line);
      }
    }
    flushPara();
    flushList();
  }
  return blocks;
}

export interface PolicyView {
  key: PolicyKey;
  title: string;
  intro?: string;
  lastUpdated?: string;
  sections: { heading: string; blocks: PolicyBlock[] }[];
}

export function toPolicyView(key: PolicyKey, p: PolicyPayload): PolicyView {
  return {
    key,
    title: p.title,
    intro: p.intro,
    lastUpdated: p.lastUpdated,
    sections: p.sections.map((s) => ({ heading: s.heading, blocks: toPolicyBlocks(s.body) })),
  };
}

/**
 * What the storefront shows (pure). Deactivated → null (page hidden). The
 * default is used until something is published, while the database is
 * unavailable, and if the stored content is no longer valid.
 */
export function resolvePolicy(key: PolicyKey, result: { source: "cms" | "fallback"; items: readonly { payload: unknown }[] }): PolicyView | null {
  if (result.source === "cms" && result.items.length === 0) return null;
  const parsed = policyPayloadSchema.safeParse(result.items[0]?.payload);
  return toPolicyView(key, parsed.success ? parsed.data : POLICY_DEFAULTS[key]);
}

export function isPolicyKey(v: string): v is PolicyKey {
  return (POLICY_KEYS as readonly string[]).includes(v);
}
