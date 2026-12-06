"use client";

import { Info, Send } from "lucide-react";
import { useId, useState, type FormEvent } from "react";
import { whatsappHref } from "@/data/store";
import {
  composeWholesaleEnquiry,
  validateWholesaleEnquiry,
  WHOLESALE_LIMITS,
  type WholesaleEnquiry,
  type WholesaleEnquiryField,
} from "@/lib/storefront/wholesale";

const FIELD =
  "mt-1.5 w-full rounded-xl border bg-white px-4 text-[15px] text-brand-black placeholder:text-brand-text/45 focus:border-brand-gold focus:shadow-[0_0_0_3px_rgba(198,167,106,0.2)] focus:outline-none";

const EMPTY: WholesaleEnquiry = { name: "", businessName: "", whatsapp: "", email: "", quantity: "", message: "" };

const FIELDS: readonly {
  key: WholesaleEnquiryField;
  label: string;
  optional?: boolean;
  type?: string;
  autoComplete?: string;
  inputMode?: "tel" | "email" | "text";
  placeholder?: string;
  wide?: boolean;
}[] = [
  { key: "name", label: "Name", autoComplete: "name" },
  { key: "businessName", label: "Business name", autoComplete: "organization" },
  { key: "whatsapp", label: "WhatsApp number", type: "tel", autoComplete: "tel", inputMode: "tel", placeholder: "+91 98765 43210" },
  { key: "email", label: "Email", optional: true, type: "email", autoComplete: "email", inputMode: "email" },
  { key: "quantity", label: "Required quantity", placeholder: "e.g. 5 kg per fragrance, monthly", wide: true },
];

/**
 * Wholesale enquiry form. There is no enquiry endpoint on this website yet,
 * so the enquiry is not sent to or stored by the site: once every field is
 * valid, "Submit Wholesale Enquiry" opens WhatsApp with the whole enquiry
 * filled in, addressed to the store's configured number, and the visitor
 * sends it there. The page says so (no pretend "sent" message).
 */
export function WholesaleEnquiryForm() {
  const id = useId();
  const [values, setValues] = useState<WholesaleEnquiry>(EMPTY);
  const [errors, setErrors] = useState<Partial<Record<WholesaleEnquiryField, string>>>({});
  const [opened, setOpened] = useState(false);

  const set = (k: WholesaleEnquiryField, v: string) => {
    setValues((s) => ({ ...s, [k]: v }));
    if (errors[k]) setErrors((e) => ({ ...e, [k]: undefined }));
  };

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    const found = validateWholesaleEnquiry(values);
    setErrors(found);
    const first = (Object.keys(found) as WholesaleEnquiryField[])[0];
    if (first) {
      document.getElementById(`${id}-${first}`)?.focus();
      return;
    }
    window.open(whatsappHref(composeWholesaleEnquiry(values)), "_blank", "noopener,noreferrer");
    setOpened(true);
  };

  const field = (f: (typeof FIELDS)[number]) => {
    const err = errors[f.key];
    return (
      <div key={f.key} className={f.wide ? "sm:col-span-2" : ""}>
        <label htmlFor={`${id}-${f.key}`} className="text-[13.5px] font-semibold text-brand-black">
          {f.label} {f.optional ? <span className="font-normal text-brand-text/55">(optional)</span> : null}
        </label>
        <input
          id={`${id}-${f.key}`}
          name={f.key}
          type={f.type ?? "text"}
          value={values[f.key]}
          onChange={(e) => set(f.key, e.target.value)}
          maxLength={WHOLESALE_LIMITS[f.key]}
          autoComplete={f.autoComplete}
          inputMode={f.inputMode}
          placeholder={f.placeholder}
          required={!f.optional}
          aria-invalid={err ? true : undefined}
          aria-describedby={err ? `${id}-${f.key}-error` : undefined}
          className={`${FIELD} h-12 ${err ? "border-red-700/70" : "border-brand-gold/45"}`}
        />
        {err ? (
          <p id={`${id}-${f.key}-error`} className="mt-1.5 text-[13px] text-red-800">
            {err}
          </p>
        ) : null}
      </div>
    );
  };

  const msgErr = errors.message;
  return (
    <form onSubmit={onSubmit} noValidate className="space-y-5" aria-describedby={`${id}-note`} data-wholesale-form>
      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">{FIELDS.map(field)}</div>
      <div>
        <label htmlFor={`${id}-message`} className="text-[13.5px] font-semibold text-brand-black">
          Message
        </label>
        <textarea
          id={`${id}-message`}
          name="message"
          value={values.message}
          onChange={(e) => set("message", e.target.value)}
          maxLength={WHOLESALE_LIMITS.message}
          rows={5}
          required
          placeholder="Fragrances you are interested in, intended use, delivery location…"
          aria-invalid={msgErr ? true : undefined}
          aria-describedby={msgErr ? `${id}-message-error` : undefined}
          className={`${FIELD} resize-y py-3 leading-relaxed ${msgErr ? "border-red-700/70" : "border-brand-gold/45"}`}
        />
        {msgErr ? (
          <p id={`${id}-message-error`} className="mt-1.5 text-[13px] text-red-800">
            {msgErr}
          </p>
        ) : null}
      </div>

      <p id={`${id}-note`} className="flex gap-2.5 rounded-xl bg-brand-cream/70 px-4 py-3 text-[13px] leading-relaxed text-brand-text/75 ring-1 ring-brand-gold/25" data-wholesale-form-note>
        <Info aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-[#7a5a2b]" strokeWidth={1.75} />
        <span>
          Online form submission is not set up yet, so nothing is sent from this page. Submitting opens WhatsApp with your enquiry filled in: press send in WhatsApp to reach our wholesale team.
        </span>
      </p>

      <button
        type="submit"
        className="group inline-flex min-h-12 w-full items-center justify-center gap-2.5 rounded-full bg-brand-black px-7 text-[12.5px] font-semibold tracking-[0.14em] text-white uppercase transition-[background-color,scale] duration-300 hover:bg-[#3a3833] active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-brand-gold motion-reduce:transition-none sm:w-auto"
      >
        Submit Wholesale Enquiry
        <Send aria-hidden="true" className="size-4" strokeWidth={1.75} />
        <span className="sr-only">(opens WhatsApp in a new tab)</span>
      </button>

      {/* Polite status: WhatsApp was opened, the enquiry is not sent until the visitor sends it there. */}
      <p role="status" className="min-h-5 text-[13.5px] text-brand-text/75">
        {opened ? "WhatsApp has opened with your enquiry. Please press send in WhatsApp to deliver it to our team." : ""}
      </p>
    </form>
  );
}
