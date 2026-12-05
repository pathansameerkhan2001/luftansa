"use client";

/**
 * Admin order actions (status changes, courier details, offline payment,
 * refund requests, return decisions). The buttons shown come from the
 * server's lifecycle rules, and every request is validated again on the
 * server; `version` makes a change from an outdated view fail safely.
 */
import { useRouter } from "next/navigation";
import { useState, type FormEvent, type ReactNode } from "react";
import { BTN_DANGER, BTN_PRIMARY, BTN_SECONDARY, FeedbackBanner, INPUT, type Feedback } from "@/components/admin/cms/ui";
import { ORDER_STATUS_LABEL, type OrderStatus, type Shipment } from "@/lib/orders/schemas";

const LABEL = "block text-[12.5px] font-semibold text-brand-text/75";

const ACTION_LABEL: Partial<Record<OrderStatus, string>> = {
  CONFIRMED: "Confirm order",
  PROCESSING: "Start processing",
  PACKED: "Mark packed",
  SHIPPED: "Mark shipped",
  OUT_FOR_DELIVERY: "Mark out for delivery",
  DELIVERED: "Mark delivered",
  CANCELLED: "Cancel order",
};

function useAction() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<Feedback>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  async function run(url: string, method: "POST" | "PUT", body: unknown, success: string): Promise<boolean> {
    if (busy) return false;
    setBusy(true);
    setFeedback(null);
    setFieldErrors({});
    try {
      const res = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const data = (await res.json().catch(() => ({}))) as { message?: string; fieldErrors?: Record<string, string> };
      if (!res.ok) {
        if (data.fieldErrors) setFieldErrors(data.fieldErrors);
        setFeedback({ tone: "error", message: res.status === 401 ? "Your session has expired. Please sign in again." : (data.message ?? `Request failed (${res.status})`) });
        return false;
      }
      setFeedback({ tone: "success", message: success });
      router.refresh();
      return true;
    } catch {
      setFeedback({ tone: "error", message: "Could not reach the server. Check your connection and try again." });
      return false;
    } finally {
      setBusy(false);
    }
  }
  return { busy, feedback, setFeedback, fieldErrors, run };
}

function FieldError({ id, message }: { id: string; message?: string }) {
  return message ? (
    <p id={id} className="mt-1 text-[12.5px] text-[#8a2f22]">
      {message}
    </p>
  ) : null;
}

function ShipmentFields({ value, onChange, errors, today, prefix }: { value: ShipmentDraft; onChange: (v: ShipmentDraft) => void; errors: Record<string, string>; today: string; prefix: string }) {
  const err = (k: string) => errors[`shipment.${k}`] ?? errors[k];
  const field = (k: keyof ShipmentDraft, label: string, props: Record<string, unknown> = {}) => (
    <label className="block">
      <span className={LABEL}>{label}</span>
      <input
        {...props}
        id={`${prefix}-${k}`}
        value={value[k]}
        onChange={(e) => onChange({ ...value, [k]: e.target.value })}
        aria-invalid={err(k) ? true : undefined}
        aria-describedby={err(k) ? `${prefix}-${k}-error` : undefined}
        className={`${INPUT} mt-1`}
      />
      <FieldError id={`${prefix}-${k}-error`} message={err(k)} />
    </label>
  );
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {field("courier", "Courier company", { required: true, maxLength: 80 })}
      {field("trackingNumber", "Tracking number", { required: true, maxLength: 60 })}
      <div className="sm:col-span-2">{field("trackingUrl", "Courier tracking link (optional)", { type: "url", placeholder: "https://", maxLength: 500 })}</div>
      {field("dispatchDate", "Dispatch date", { type: "date", required: true, max: today })}
      {field("estimatedDeliveryDate", "Estimated delivery (optional)", { type: "date", min: value.dispatchDate || undefined })}
    </div>
  );
}

interface ShipmentDraft {
  courier: string;
  trackingNumber: string;
  trackingUrl: string;
  dispatchDate: string;
  estimatedDeliveryDate: string;
}
const draftOf = (s: Shipment | undefined, today: string): ShipmentDraft => ({
  courier: s?.courier ?? "",
  trackingNumber: s?.trackingNumber ?? "",
  trackingUrl: s?.trackingUrl ?? "",
  dispatchDate: s?.dispatchDate ?? today,
  estimatedDeliveryDate: s?.estimatedDeliveryDate ?? "",
});
const shipmentBody = (d: ShipmentDraft) => ({
  courier: d.courier,
  trackingNumber: d.trackingNumber,
  ...(d.trackingUrl.trim() ? { trackingUrl: d.trackingUrl.trim() } : {}),
  dispatchDate: d.dispatchDate,
  ...(d.estimatedDeliveryDate ? { estimatedDeliveryDate: d.estimatedDeliveryDate } : {}),
});

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="border-t border-[#efe6d4] pt-4 first:border-t-0 first:pt-0">
      <h3 className="text-[13px] font-semibold tracking-wide text-brand-black">{title}</h3>
      <div className="mt-3">{children}</div>
    </div>
  );
}

export function OrderActions(props: {
  orderId: string;
  version: number;
  channel: "online" | "whatsapp";
  status: OrderStatus;
  transitions: OrderStatus[];
  shipment?: Shipment;
  shipmentEditable: boolean;
  canRecordOfflinePayment: boolean;
  refundablePaise: number | null;
  today: string;
}) {
  const { busy, feedback, setFeedback, fieldErrors, run } = useAction();
  const [target, setTarget] = useState<OrderStatus | null>(null);
  const [note, setNote] = useState("");
  const [ship, setShip] = useState<ShipmentDraft>(draftOf(props.shipment, props.today));
  const [editShipment, setEditShipment] = useState(false);
  const [pay, setPay] = useState({ method: "UPI", reference: "", receivedOn: props.today });
  const [refund, setRefund] = useState({ amount: "", reason: "" });
  const base = `/api/admin/orders/${props.orderId}`;

  async function submitStatus(e: FormEvent) {
    e.preventDefault();
    if (!target) return;
    const needsShipment = target === "SHIPPED" && !props.shipment;
    const ok = await run(
      `${base}/status`,
      "POST",
      { to: target, note: note.trim() || undefined, expectedVersion: props.version, ...(needsShipment ? { shipment: shipmentBody(ship) } : {}) },
      `Order marked ${ORDER_STATUS_LABEL[target].toLowerCase()}.`,
    );
    if (ok) {
      setTarget(null);
      setNote("");
    }
  }

  const nothingToDo = props.transitions.length === 0 && !props.shipmentEditable && !props.canRecordOfflinePayment && props.refundablePaise === null;

  return (
    <div className="space-y-5">
      <FeedbackBanner feedback={feedback} onDismiss={() => setFeedback(null)} />
      {nothingToDo ? <p className="text-[13.5px] text-brand-text/70">No further changes are possible for this order.</p> : null}

      {props.transitions.length ? (
        <Section title="Order status">
          <div className="flex flex-wrap gap-2">
            {props.transitions.map((to) => (
              <button
                key={to}
                type="button"
                aria-pressed={target === to}
                onClick={() => {
                  setTarget(target === to ? null : to);
                  setFeedback(null);
                }}
                className={to === "CANCELLED" ? (target === to ? BTN_DANGER : BTN_SECONDARY) : target === to ? BTN_PRIMARY : BTN_SECONDARY}
              >
                {ACTION_LABEL[to] ?? ORDER_STATUS_LABEL[to]}
              </button>
            ))}
          </div>
          {target ? (
            <form onSubmit={submitStatus} className="mt-4 space-y-3 rounded-xl bg-brand-cream/60 p-4 ring-1 ring-[#e3d6bd]">
              {target === "CONFIRMED" && props.channel === "whatsapp" ? (
                <p className="text-[13px] text-brand-text/80">Confirming takes the items from stock. The payment stays pending until you record it.</p>
              ) : null}
              {target === "CANCELLED" ? (
                <p className="text-[13px] text-brand-text/80">Stock taken for this order is given back automatically. Cancelling never refunds a payment: issue refunds in the Razorpay Dashboard.</p>
              ) : null}
              {target === "SHIPPED" && !props.shipment ? <ShipmentFields value={ship} onChange={setShip} errors={fieldErrors} today={props.today} prefix="ship-new" /> : null}
              <label className="block">
                <span className={LABEL}>{target === "CANCELLED" ? "Reason for cancelling (required)" : "Note (optional)"}</span>
                <textarea
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  maxLength={300}
                  rows={2}
                  required={target === "CANCELLED"}
                  minLength={target === "CANCELLED" ? 3 : undefined}
                  className={`${INPUT} mt-1`}
                />
              </label>
              <div className="flex flex-wrap gap-2">
                <button type="submit" disabled={busy} className={target === "CANCELLED" ? BTN_DANGER : BTN_PRIMARY}>
                  {busy ? "Saving…" : `${ACTION_LABEL[target] ?? ORDER_STATUS_LABEL[target]}`}
                </button>
                <button type="button" onClick={() => setTarget(null)} className={BTN_SECONDARY}>
                  Keep as is
                </button>
              </div>
            </form>
          ) : null}
        </Section>
      ) : null}

      {props.shipmentEditable ? (
        <Section title="Courier details">
          {editShipment || !props.shipment ? (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (await run(`${base}/shipment`, "PUT", { shipment: shipmentBody(ship), expectedVersion: props.version }, "Courier details saved.")) setEditShipment(false);
              }}
              className="space-y-3"
            >
              <ShipmentFields value={ship} onChange={setShip} errors={fieldErrors} today={props.today} prefix="ship-edit" />
              <div className="flex gap-2">
                <button type="submit" disabled={busy} className={BTN_PRIMARY}>
                  {busy ? "Saving…" : "Save courier details"}
                </button>
                {props.shipment ? (
                  <button type="button" onClick={() => setEditShipment(false)} className={BTN_SECONDARY}>
                    Cancel
                  </button>
                ) : null}
              </div>
            </form>
          ) : (
            <button type="button" onClick={() => setEditShipment(true)} className={BTN_SECONDARY}>
              Edit courier details
            </button>
          )}
        </Section>
      ) : null}

      {props.canRecordOfflinePayment ? (
        <Section title="Record offline payment (WhatsApp)">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              await run(`${base}/offline-payment`, "POST", { method: pay.method, reference: pay.reference.trim() || undefined, receivedOn: pay.receivedOn, expectedVersion: props.version }, "Offline payment recorded.");
            }}
            className="space-y-3"
          >
            <p className="text-[13px] text-brand-text/75">For the full order total, received by UPI or cash. This is kept separate from Razorpay payments.</p>
            <div className="grid gap-3 sm:grid-cols-3">
              <label className="block">
                <span className={LABEL}>Method</span>
                <select value={pay.method} onChange={(e) => setPay({ ...pay, method: e.target.value })} className={`${INPUT} mt-1`}>
                  <option value="UPI">UPI</option>
                  <option value="CASH">Cash</option>
                </select>
              </label>
              <label className="block">
                <span className={LABEL}>Received on</span>
                <input type="date" required max={props.today} value={pay.receivedOn} onChange={(e) => setPay({ ...pay, receivedOn: e.target.value })} className={`${INPUT} mt-1`} />
                <FieldError id="pay-date-error" message={fieldErrors.receivedOn} />
              </label>
              <label className="block">
                <span className={LABEL}>UPI reference (optional)</span>
                <input value={pay.reference} maxLength={80} onChange={(e) => setPay({ ...pay, reference: e.target.value })} className={`${INPUT} mt-1`} />
              </label>
            </div>
            <button type="submit" disabled={busy} className={BTN_PRIMARY}>
              {busy ? "Saving…" : "Record payment"}
            </button>
          </form>
        </Section>
      ) : null}

      {props.refundablePaise !== null ? (
        <Section title="Record a refund request">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (await run(`${base}/refund-requests`, "POST", { reason: refund.reason, amountInr: Number(refund.amount) }, "Refund request recorded. Issue the refund in the Razorpay Dashboard; the payment status updates when Razorpay confirms it.")) {
                setRefund({ amount: "", reason: "" });
              }
            }}
            className="space-y-3"
          >
            <p className="text-[13px] text-brand-text/75">
              No money moves here. Refundable: ₹{(props.refundablePaise / 100).toLocaleString("en-IN")}.
            </p>
            <div className="grid gap-3 sm:grid-cols-[10rem_minmax(0,1fr)]">
              <label className="block">
                <span className={LABEL}>Amount (₹)</span>
                <input type="number" required min={1} step="0.01" max={props.refundablePaise / 100} inputMode="decimal" value={refund.amount} onChange={(e) => setRefund({ ...refund, amount: e.target.value })} className={`${INPUT} mt-1`} />
                <FieldError id="refund-amount-error" message={fieldErrors.amountPaise ?? fieldErrors.amountInr} />
              </label>
              <label className="block">
                <span className={LABEL}>Reason</span>
                <input required minLength={3} maxLength={300} value={refund.reason} onChange={(e) => setRefund({ ...refund, reason: e.target.value })} className={`${INPUT} mt-1`} />
              </label>
            </div>
            <button type="submit" disabled={busy} className={BTN_SECONDARY}>
              {busy ? "Saving…" : "Record refund request"}
            </button>
          </form>
        </Section>
      ) : null}
    </div>
  );
}

/** Decision buttons for one return/refund request. */
export function ReturnDecision({ orderId, returnId, status, refundablePaise }: { orderId: string; returnId: string; status: "REQUESTED" | "APPROVED"; refundablePaise: number }) {
  const { busy, feedback, setFeedback, run } = useAction();
  const [mode, setMode] = useState<"approve" | "reject" | "complete" | null>(null);
  const [note, setNote] = useState("");
  const [amount, setAmount] = useState("");
  const url = `/api/admin/orders/${orderId}/returns/${returnId}`;
  return (
    <div className="mt-3 space-y-3">
      <FeedbackBanner feedback={feedback} onDismiss={() => setFeedback(null)} />
      <div className="flex flex-wrap gap-2">
        {status === "REQUESTED" ? (
          <>
            <button type="button" onClick={() => setMode(mode === "approve" ? null : "approve")} aria-pressed={mode === "approve"} className={mode === "approve" ? BTN_PRIMARY : BTN_SECONDARY}>
              Approve
            </button>
            <button type="button" onClick={() => setMode(mode === "reject" ? null : "reject")} aria-pressed={mode === "reject"} className={mode === "reject" ? BTN_DANGER : BTN_SECONDARY}>
              Reject
            </button>
          </>
        ) : (
          <button type="button" onClick={() => setMode(mode === "complete" ? null : "complete")} aria-pressed={mode === "complete"} className={mode === "complete" ? BTN_PRIMARY : BTN_SECONDARY}>
            Mark completed
          </button>
        )}
      </div>
      {mode ? (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            const body =
              mode === "approve"
                ? { action: "approve", note: note.trim() || undefined, ...(amount ? { refundAmountInr: Number(amount) } : {}) }
                : mode === "reject"
                  ? { action: "reject", note: note.trim() }
                  : { action: "complete", note: note.trim() || undefined };
            if (await run(url, "POST", body, mode === "approve" ? "Request approved." : mode === "reject" ? "Request rejected." : "Request completed.")) setMode(null);
          }}
          className="space-y-3 rounded-xl bg-brand-cream/60 p-3.5 ring-1 ring-[#e3d6bd]"
        >
          {mode === "approve" && refundablePaise > 0 ? (
            <label className="block max-w-[12rem]">
              <span className={LABEL}>Refund to issue (₹, optional)</span>
              <input type="number" min={0} step="0.01" max={refundablePaise / 100} value={amount} onChange={(e) => setAmount(e.target.value)} className={`${INPUT} mt-1`} />
            </label>
          ) : null}
          <label className="block">
            <span className={LABEL}>{mode === "reject" ? "Reason (required, shown to the team)" : "Note (optional)"}</span>
            <input value={note} onChange={(e) => setNote(e.target.value)} required={mode === "reject"} maxLength={mode === "complete" ? 300 : 500} className={`${INPUT} mt-1`} />
          </label>
          <button type="submit" disabled={busy} className={mode === "reject" ? BTN_DANGER : BTN_PRIMARY}>
            {busy ? "Saving…" : mode === "approve" ? "Approve request" : mode === "reject" ? "Reject request" : "Mark completed"}
          </button>
        </form>
      ) : null}
    </div>
  );
}

/** Return settings form (Returns & Refunds page). */
export function ReturnSettingsForm({ enabled, windowDays, version }: { enabled: boolean; windowDays: number | null; version: number | null }) {
  const { busy, feedback, setFeedback, fieldErrors, run } = useAction();
  const [on, setOn] = useState(enabled);
  const [days, setDays] = useState(windowDays === null ? "" : String(windowDays));
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        await run("/api/admin/settings/returns", "PUT", { customerRequestsEnabled: on, windowDays: days.trim() ? Number(days) : null, expectedVersion: version }, "Return settings saved.");
      }}
      className="space-y-4"
    >
      <FeedbackBanner feedback={feedback} onDismiss={() => setFeedback(null)} />
      <label className="flex items-start gap-3">
        <input type="checkbox" checked={on} onChange={(e) => setOn(e.target.checked)} className="mt-1 size-4 accent-[#161513]" />
        <span>
          <span className="block text-[14px] font-medium text-brand-black">Customers can request a return online</span>
          <span className="block text-[12.5px] text-brand-text/65">From the order tracking page, once an order is delivered. Every request still needs your approval.</span>
        </span>
      </label>
      <label className="block max-w-xs">
        <span className={LABEL}>Return period after delivery (days)</span>
        <input type="number" min={1} max={365} value={days} onChange={(e) => setDays(e.target.value)} placeholder="Not set" className={`${INPUT} mt-1`} />
        <span className="mt-1 block text-[12.5px] text-brand-text/60">Leave empty until the return policy is final: there is then no automatic limit.</span>
        <FieldError id="window-error" message={fieldErrors.windowDays} />
      </label>
      <button type="submit" disabled={busy} className={BTN_PRIMARY}>
        {busy ? "Saving…" : "Save settings"}
      </button>
    </form>
  );
}

