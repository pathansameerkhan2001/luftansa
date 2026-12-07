"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertCircle, CreditCard, Landmark, Loader2, Lock, MessageCircle, Smartphone } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { formatInr } from "@/data/products";
import { STORE_NAME, whatsappHref } from "@/data/store";
import { cart, useCart, type CartLine } from "@/lib/cart/cart-store";
import {
  api,
  cartItemsPayload,
  CheckoutApiError,
  checkoutKeyFor,
  confirmationHref,
  forgetCheckoutKey,
  loadRazorpay,
  type RazorpayFailure,
  type RazorpaySuccess,
} from "@/lib/cart/checkout-client";
import { customerSchema, INDIAN_STATES, type CustomerInput } from "@/lib/orders/schemas";
import { buildWhatsAppCartMessage } from "@/lib/storefront/whatsapp-order";
import { EmptyBag, FOCUS, SummaryRows, useHydrated, useQuote } from "@/components/cart/CartView";

const DETAILS_KEY = "luftansa:checkout-details";
const EMPTY_CUSTOMER: CustomerInput = { name: "", phone: "", email: "", addressLine1: "", addressLine2: "", city: "", state: "" as CustomerInput["state"], pincode: "" };

type Phase = "idle" | "creating" | "paying" | "verifying" | "whatsapp" | "done";
type Notice = { tone: "error" | "info" | "success"; title: string; body?: ReactNode } | null;

function Field({
  id,
  label,
  error,
  children,
  hint,
  className = "",
}: {
  id: string;
  label: string;
  error?: string;
  hint?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={className}>
      <label htmlFor={id} className="block text-[13px] font-semibold tracking-[0.02em] text-brand-black">
        {label}
      </label>
      <div className="mt-1.5">{children}</div>
      {error ? (
        <p id={`${id}-error`} className="mt-1.5 text-[12.5px] font-medium text-[#9a3b2b]">
          {error}
        </p>
      ) : hint ? (
        <p id={`${id}-hint`} className="mt-1.5 text-[12px] text-brand-text/60">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

const inputClass = (error?: string) =>
  `block h-12 w-full rounded-xl border bg-white px-3.5 text-[15px] text-brand-black placeholder:text-brand-text/40 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-gold/60 disabled:opacity-60 ${
    error ? "border-[#c46a55]" : "border-brand-gold/45 hover:border-brand-gold"
  }`;

function NoticeBox({ notice }: { notice: NonNullable<Notice> }) {
  const tone =
    notice.tone === "error"
      ? "border-[#e2b8ab] bg-[#fbeee9] text-[#7d2f21]"
      : notice.tone === "success"
        ? "border-[#bcd5b6] bg-[#eef6ec] text-[#2f5a2b]"
        : "border-brand-gold/45 bg-brand-cream text-brand-text";
  return (
    <div role={notice.tone === "error" ? "alert" : "status"} className={`flex gap-3 rounded-2xl border p-4 ${tone}`}>
      <AlertCircle aria-hidden="true" className="mt-0.5 size-5 shrink-0" strokeWidth={1.75} />
      <div className="min-w-0 text-[14px] leading-relaxed">
        <p className="font-semibold">{notice.title}</p>
        {notice.body ? <div className="mt-0.5">{notice.body}</div> : null}
      </div>
    </div>
  );
}

function SummaryLines({ lines, quoteLines }: { lines: readonly CartLine[]; quoteLines?: { productId: string; variantId: string; productName: string; productType: string; sizeLabel: string; quantity: number; lineTotalInr: number }[] }) {
  return (
    <ul className="divide-y divide-brand-gold/20">
      {lines.map((l) => {
        const q = quoteLines?.find((x) => x.productId === l.productId && x.variantId === l.variantId);
        return (
          <li key={`${l.productId}:${l.variantId}`} className="flex items-start justify-between gap-3 py-3 text-[14px]">
            <div className="min-w-0">
              <p className="font-semibold text-brand-black">{q?.productName ?? l.name}</p>
              <p className="text-[12.5px] text-brand-text/70">
                {q ? `${q.productType} · ` : ""}
                {q?.sizeLabel ?? l.sizeLabel} × {l.quantity}
              </p>
            </div>
            <p className="shrink-0 font-medium text-brand-black tabular-nums">{formatInr(q?.lineTotalInr ?? l.priceInr * l.quantity)}</p>
          </li>
        );
      })}
    </ul>
  );
}

/** /checkout: delivery details, order summary, Pay Online (Razorpay) or Order on WhatsApp. */
export function CheckoutView() {
  const router = useRouter();
  const hydrated = useHydrated();
  const lines = useCart();
  const quote = useQuote(lines);
  const [customer, setCustomer] = useState<CustomerInput>(EMPTY_CUSTOMER);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [phase, setPhase] = useState<Phase>("idle");
  const [notice, setNotice] = useState<Notice>(null);
  const busy = useRef(false);
  const noticeRef = useRef<HTMLDivElement>(null);

  // Restore details typed earlier in this browser session.
  useEffect(() => {
    try {
      const saved = JSON.parse(sessionStorage.getItem(DETAILS_KEY) ?? "null") as Partial<CustomerInput> | null;
      if (saved) setCustomer((c) => ({ ...c, ...saved }));
    } catch {
      /* ignore */
    }
  }, []);
  useEffect(() => {
    try {
      sessionStorage.setItem(DETAILS_KEY, JSON.stringify(customer));
    } catch {
      /* ignore */
    }
  }, [customer]);
  useEffect(() => {
    if (notice) noticeRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [notice]);

  // The placeholder reserves roughly the checkout's height so the footer starts below the fold and does not jump when the
  // form appears (measured: CLS 0.35 → 0.0005 on mobile with a bag, 0.11 → 0.01 empty).
  if (!hydrated) return <p className="mt-10 min-h-[60svh] text-center text-[14px] text-brand-text/60">Loading checkout…</p>;
  if (lines.length === 0 && phase !== "done") return <EmptyBag />;

  const ready = quote.status === "ready" ? quote.quote : null;
  const dbUnavailable = quote.status === "error" && quote.unavailable;
  const hasIssues = Boolean(ready && ready.issues.length > 0);
  const locked = phase !== "idle";

  const set = (k: keyof CustomerInput) => (e: { target: { value: string } }) => {
    setCustomer((c) => ({ ...c, [k]: e.target.value }));
    if (errors[k])
      setErrors((prev) => {
        const next = { ...prev };
        delete next[k];
        return next;
      });
  };

  /** Validates in the browser (the server validates again). Returns the payload or null. */
  const validate = () => {
    const parsed = customerSchema.safeParse(customer);
    if (!parsed.success) {
      const next: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const k = String(issue.path[0]);
        if (!next[k]) next[k] = issue.message;
      }
      setErrors(next);
      const first = Object.keys(next)[0];
      document.getElementById(`co-${first}`)?.focus();
      setNotice({ tone: "error", title: "Please check your delivery details." });
      return null;
    }
    setErrors({});
    return { customer, items: cartItemsPayload(cart.lines()) };
  };

  const showApiError = (e: unknown) => {
    if (e instanceof CheckoutApiError) {
      if (e.body.fieldErrors) {
        const next: Record<string, string> = {};
        for (const [path, message] of Object.entries(e.body.fieldErrors)) next[path.replace(/^customer\./, "")] = message;
        setErrors(next);
      }
      setNotice({ tone: "error", title: e.body.message });
    } else {
      setNotice({ tone: "error", title: "Something went wrong. Please try again." });
    }
  };

  /* ---------------------------------------------------------------------- */
  /* Pay online                                                             */
  /* ---------------------------------------------------------------------- */

  const payOnline = async () => {
    if (busy.current) return; // no repeated submissions
    const payload = validate();
    if (!payload) return;
    busy.current = true;
    setNotice(null);
    setPhase("creating");

    const fingerprint = `online:${JSON.stringify(payload)}`;
    let key = checkoutKeyFor(fingerprint);
    try {
      let started;
      try {
        started = await api.startOnline({ idempotencyKey: key, ...payload });
      } catch (e) {
        // The same key was used for different details (e.g. prices changed): retry once with a new key.
        if (e instanceof CheckoutApiError && e.body.error === "checkout_key_reused") {
          key = checkoutKeyFor(fingerprint, true);
          started = await api.startOnline({ idempotencyKey: key, ...payload });
        } else throw e;
      }

      if (started.status === "paid") {
        cart.clear();
        forgetCheckoutKey();
        setPhase("done");
        router.replace(confirmationHref(started.orderId, key));
        return;
      }

      const Razorpay = await loadRazorpay();
      if (!Razorpay) {
        throw new CheckoutApiError(0, { error: "script", message: "The secure payment window could not be loaded. Check your connection and try again." });
      }

      const { orderId } = started;
      let settled = false;
      let lastFailure: string | undefined;

      const rzp = new Razorpay({
        key: started.keyId,
        amount: started.amountPaise,
        currency: started.currency,
        order_id: started.razorpayOrderId,
        name: STORE_NAME,
        description: `Order ${orderId}`,
        image: `${window.location.origin}/icon.png`,
        prefill: started.prefill,
        notes: { order_id: orderId },
        theme: { color: "#171717" },
        retry: { enabled: true },
        // UPI (Google Pay, PhonePe, Paytm and other UPI apps), cards and netbanking.
        // Razorpay shows only what is enabled and available for this account.
        config: {
          display: {
            blocks: {
              luftansa: {
                name: "Pay using",
                instruments: [{ method: "upi" }, { method: "card" }, { method: "netbanking" }],
              },
            },
            sequence: ["block.luftansa"],
            preferences: { show_default_blocks: false },
          },
        },
        modal: {
          confirm_close: true,
          ondismiss: () => {
            if (settled) return;
            settled = true;
            busy.current = false;
            setPhase("idle");
            api.paymentEvent({ orderId, idempotencyKey: key, kind: "dismissed" }).catch(() => {});
            setNotice(
              lastFailure
                ? { tone: "error", title: "Payment was not completed.", body: <>{lastFailure} No money has been taken for this attempt. You can try again or choose another payment method.</> }
                : { tone: "info", title: "Payment cancelled.", body: "You closed the payment window, so nothing was charged. Your bag and details are saved: you can pay whenever you are ready." },
            );
          },
        },
        handler: async (response: RazorpaySuccess) => {
          settled = true;
          setPhase("verifying");
          try {
            const result = await api.verify({
              orderId,
              idempotencyKey: key,
              razorpay_order_id: response.razorpay_order_id,
              razorpay_payment_id: response.razorpay_payment_id,
              razorpay_signature: response.razorpay_signature,
            });
            if (result.status === "failed") {
              busy.current = false;
              setPhase("idle");
              setNotice({ tone: "error", title: "Payment failed.", body: "Your bank declined this payment. Please try again or use another method." });
              return;
            }
            // Paid, or still being confirmed by Razorpay: the confirmation page shows the verified status.
            if (result.status === "paid") {
              cart.clear();
              forgetCheckoutKey();
            }
            setPhase("done");
            router.replace(confirmationHref(orderId, key));
          } catch (e) {
            if (e instanceof CheckoutApiError && e.body.error === "invalid_signature") {
              busy.current = false;
              setPhase("idle");
              setNotice({ tone: "error", title: "We could not verify this payment.", body: <>If money was debited, please contact us with order reference <strong>{orderId}</strong>.</> });
              return;
            }
            // Network or server problem after paying: the server confirms the payment
            // independently (webhook), so show the order status page.
            setPhase("done");
            router.replace(confirmationHref(orderId, key));
          }
        },
      });

      rzp.on("payment.failed", (response: RazorpayFailure) => {
        const err = response.error ?? {};
        lastFailure = err.description ? `${err.description}.`.replace(/\.\.$/, ".") : "The payment did not go through.";
        api
          .paymentEvent({
            orderId,
            idempotencyKey: key,
            kind: "failed",
            error: { code: err.code, description: err.description, reason: err.reason, source: err.source, step: err.step, paymentId: err.metadata?.payment_id },
          })
          .catch(() => {});
      });

      setPhase("paying");
      rzp.open();
    } catch (e) {
      busy.current = false;
      setPhase("idle");
      showApiError(e);
    }
  };

  /* ---------------------------------------------------------------------- */
  /* Order on WhatsApp                                                      */
  /* ---------------------------------------------------------------------- */

  const orderOnWhatsApp = async () => {
    if (busy.current) return;
    const payload = validate();
    if (!payload) return;
    busy.current = true;
    setNotice(null);
    setPhase("whatsapp");
    const fingerprint = `whatsapp:${JSON.stringify(payload)}`;
    let key = checkoutKeyFor(fingerprint);
    try {
      let result;
      try {
        result = await api.whatsapp({ idempotencyKey: key, ...payload });
      } catch (e) {
        if (e instanceof CheckoutApiError && e.body.error === "checkout_key_reused") {
          key = checkoutKeyFor(fingerprint, true);
          result = await api.whatsapp({ idempotencyKey: key, ...payload });
        } else throw e;
      }
      window.open(result.whatsappUrl, "_blank", "noopener,noreferrer");
      cart.clear();
      forgetCheckoutKey();
      setPhase("done");
      router.replace(confirmationHref(result.orderId, key));
    } catch (e) {
      busy.current = false;
      setPhase("idle");
      if (e instanceof CheckoutApiError && e.status === 503) {
        // Ordering database unavailable: still let the shopper send the order on WhatsApp (not saved).
        const local = buildWhatsAppCartMessage({
          lines: cart.lines().map((l) => ({ productName: l.name, productId: l.productId, variantId: l.variantId, sizeLabel: l.sizeLabel, unitPriceInr: l.priceInr, quantity: l.quantity })),
          subtotalInr: cart.lines().reduce((s, l) => s + l.priceInr * l.quantity, 0),
          deliveryInr: 0,
          totalInr: cart.lines().reduce((s, l) => s + l.priceInr * l.quantity, 0),
          customer: customerSchema.parse(customer),
        });
        setNotice({
          tone: "info",
          title: "Send your order on WhatsApp",
          body: (
            <>
              We could not save your order online right now, but you can still send it to our team.{" "}
              <a href={whatsappHref(local)} target="_blank" rel="noopener noreferrer" className="font-semibold underline underline-offset-4">
                Open WhatsApp
              </a>
            </>
          ),
        });
        return;
      }
      showApiError(e);
    }
  };

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    void payOnline();
  };

  const canPay = Boolean(ready) && !hasIssues && !locked;
  const canWhatsApp = ((Boolean(ready) && !hasIssues) || dbUnavailable) && !locked;
  const totalLabel = ready ? formatInr(ready.totalInr) : "";

  return (
    <form onSubmit={onSubmit} noValidate className="mt-10 grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] lg:gap-10">
      <div className="min-w-0">
        {/* Always rendered (a live region must exist before its message), spaced only when it shows one. */}
        <div ref={noticeRef} aria-live="polite" className={notice ? "mb-6" : undefined}>
          {notice ? <NoticeBox notice={notice} /> : null}
        </div>

        <fieldset disabled={locked} className="rounded-[24px] border border-brand-gold/30 bg-white/80 p-5 sm:p-7">
          <legend className="sr-only">Contact details</legend>
          <h2 className="font-serif text-[24px] font-semibold text-brand-black">Contact details</h2>
          <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field id="co-name" label="Full name" error={errors.name} className="sm:col-span-2">
              <input id="co-name" name="name" autoComplete="name" value={customer.name} onChange={set("name")} aria-invalid={!!errors.name} aria-describedby={errors.name ? "co-name-error" : undefined} className={inputClass(errors.name)} />
            </Field>
            <Field id="co-phone" label="Mobile number" error={errors.phone} hint="10-digit Indian mobile number">
              <div className="flex">
                <span className="inline-flex h-12 items-center rounded-l-xl border border-r-0 border-brand-gold/45 bg-brand-cream px-3 text-[14.5px] text-brand-text/75">+91</span>
                <input id="co-phone" name="phone" type="tel" inputMode="numeric" autoComplete="tel-national" maxLength={14} value={customer.phone} onChange={set("phone")} aria-invalid={!!errors.phone} aria-describedby={errors.phone ? "co-phone-error" : "co-phone-hint"} className={`${inputClass(errors.phone)} rounded-l-none`} />
              </div>
            </Field>
            <Field id="co-email" label="Email address" error={errors.email}>
              <input id="co-email" name="email" type="email" inputMode="email" autoComplete="email" value={customer.email} onChange={set("email")} aria-invalid={!!errors.email} aria-describedby={errors.email ? "co-email-error" : undefined} className={inputClass(errors.email)} />
            </Field>
          </div>
        </fieldset>

        <fieldset disabled={locked} className="mt-6 rounded-[24px] border border-brand-gold/30 bg-white/80 p-5 sm:p-7">
          <legend className="sr-only">Delivery address</legend>
          <h2 className="font-serif text-[24px] font-semibold text-brand-black">Delivery address</h2>
          <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field id="co-addressLine1" label="House / flat, building, street" error={errors.addressLine1} className="sm:col-span-2">
              <input id="co-addressLine1" name="address-line1" autoComplete="address-line1" value={customer.addressLine1} onChange={set("addressLine1")} aria-invalid={!!errors.addressLine1} aria-describedby={errors.addressLine1 ? "co-addressLine1-error" : undefined} className={inputClass(errors.addressLine1)} />
            </Field>
            <Field id="co-addressLine2" label="Area, landmark (optional)" error={errors.addressLine2} className="sm:col-span-2">
              <input id="co-addressLine2" name="address-line2" autoComplete="address-line2" value={customer.addressLine2 ?? ""} onChange={set("addressLine2")} className={inputClass(errors.addressLine2)} />
            </Field>
            <Field id="co-city" label="City" error={errors.city}>
              <input id="co-city" name="city" autoComplete="address-level2" value={customer.city} onChange={set("city")} aria-invalid={!!errors.city} aria-describedby={errors.city ? "co-city-error" : undefined} className={inputClass(errors.city)} />
            </Field>
            <Field id="co-pincode" label="PIN code" error={errors.pincode}>
              <input id="co-pincode" name="postal-code" inputMode="numeric" autoComplete="postal-code" maxLength={7} value={customer.pincode} onChange={set("pincode")} aria-invalid={!!errors.pincode} aria-describedby={errors.pincode ? "co-pincode-error" : undefined} className={inputClass(errors.pincode)} />
            </Field>
            <Field id="co-state" label="State" error={errors.state} className="sm:col-span-2">
              <select id="co-state" name="state" autoComplete="address-level1" value={customer.state} onChange={set("state")} aria-invalid={!!errors.state} aria-describedby={errors.state ? "co-state-error" : undefined} className={inputClass(errors.state)}>
                <option value="">Select your state</option>
                {INDIAN_STATES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </Field>
          </div>
        </fieldset>
      </div>

      <aside aria-labelledby="co-summary" className="min-w-0 lg:sticky lg:top-28 lg:self-start">
        <div className="rounded-[24px] border border-brand-gold/40 bg-white/90 p-5 shadow-[0_18px_40px_-30px_rgba(60,45,20,0.5)] sm:p-6">
          <div className="flex items-baseline justify-between gap-3">
            <h2 id="co-summary" className="font-serif text-[24px] font-semibold text-brand-black">
              Order summary
            </h2>
            <Link href="/cart" className={`inline-flex min-h-10 items-center text-[13px] font-medium text-brand-black underline decoration-brand-gold underline-offset-4 ${FOCUS}`}>
              Edit bag
            </Link>
          </div>
          <div className="mt-3">
            <SummaryLines lines={lines} quoteLines={ready?.lines} />
          </div>
          {ready && ready.issues.length > 0 ? (
            <p role="alert" className="mt-3 rounded-lg bg-[#fbeee9] px-3 py-2 text-[13px] font-medium text-[#9a3b2b]">
              Some items in your bag are no longer available in the chosen quantity.{" "}
              <Link href="/cart" className="underline underline-offset-4">
                Review your bag
              </Link>
            </p>
          ) : null}
          <div className="mt-4 border-t border-brand-gold/25 pt-4" aria-live="polite">
            {ready ? (
              <SummaryRows subtotalInr={ready.subtotalInr} deliveryInr={ready.deliveryInr} totalInr={ready.totalInr} />
            ) : quote.status === "error" ? (
              <p className="rounded-lg bg-brand-cream px-3 py-2 text-[13.5px] text-brand-text/80">{quote.message}</p>
            ) : (
              <p className="text-[13.5px] text-brand-text/60">Confirming prices…</p>
            )}
          </div>

          <button
            type="submit"
            disabled={!canPay}
            aria-busy={phase === "creating" || phase === "verifying"}
            className={`mt-6 inline-flex h-[52px] w-full items-center justify-center gap-2.5 rounded-xl bg-brand-black px-4 text-[15.5px] font-semibold text-white transition-[background-color,box-shadow] hover:bg-brand-text hover:shadow-[0_14px_28px_-16px_rgba(23,23,23,0.7)] disabled:cursor-not-allowed disabled:opacity-50 ${FOCUS}`}
          >
            {phase === "creating" || phase === "verifying" || phase === "paying" ? (
              <>
                <Loader2 aria-hidden="true" className="size-[18px] animate-spin motion-reduce:animate-none" />
                {phase === "creating" ? "Preparing secure payment…" : phase === "paying" ? "Complete payment in the window…" : "Confirming your payment…"}
              </>
            ) : (
              <>
                <Lock aria-hidden="true" className="size-[17px]" strokeWidth={1.9} />
                Pay online{totalLabel ? ` · ${totalLabel}` : ""}
              </>
            )}
          </button>

          <ul aria-label="Online payment methods" className="mt-3 flex flex-wrap items-center justify-center gap-x-4 gap-y-1.5 text-[12.5px] text-brand-text/70">
            <li className="inline-flex items-center gap-1.5">
              <Smartphone aria-hidden="true" className="size-4 text-brand-gold" strokeWidth={1.75} />
              UPI
            </li>
            <li className="inline-flex items-center gap-1.5">
              <CreditCard aria-hidden="true" className="size-4 text-brand-gold" strokeWidth={1.75} />
              Debit &amp; credit cards
            </li>
            <li className="inline-flex items-center gap-1.5">
              <Landmark aria-hidden="true" className="size-4 text-brand-gold" strokeWidth={1.75} />
              Netbanking
            </li>
          </ul>
          <p className="mt-2 text-center text-[11.5px] leading-relaxed text-brand-text/60">
            Secure payment by Razorpay. UPI works with Google Pay, PhonePe, Paytm and other UPI apps. The options shown depend on
            your bank and app availability.
          </p>

          <div className="my-5 flex items-center gap-3 text-[11px] font-medium tracking-[0.2em] text-brand-text/50 uppercase">
            <span aria-hidden="true" className="h-px flex-1 bg-brand-gold/30" />
            or
            <span aria-hidden="true" className="h-px flex-1 bg-brand-gold/30" />
          </div>

          <button
            type="button"
            onClick={() => void orderOnWhatsApp()}
            disabled={!canWhatsApp}
            aria-busy={phase === "whatsapp"}
            className={`inline-flex h-12 w-full items-center justify-center gap-2.5 rounded-xl border border-brand-black/80 bg-white px-4 text-[15px] font-semibold text-brand-black transition-colors hover:bg-brand-ivory disabled:cursor-not-allowed disabled:opacity-50 ${FOCUS}`}
          >
            {phase === "whatsapp" ? <Loader2 aria-hidden="true" className="size-[18px] animate-spin motion-reduce:animate-none" /> : <MessageCircle aria-hidden="true" className="size-[18px]" strokeWidth={1.75} />}
            Order on WhatsApp
          </button>
          <p className="mt-2 text-center text-[11.5px] leading-relaxed text-brand-text/60">
            Sends your order and delivery details to our team on WhatsApp. Nothing is charged: we confirm availability and
            payment with you.
          </p>
        </div>
      </aside>
    </form>
  );
}
