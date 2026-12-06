"use client";

import { Printer } from "lucide-react";

/** Opens the browser's print dialog; "Save as PDF" there downloads a copy. Hidden when printing. */
export function PrintReceiptButton() {
  return (
    <button
      type="button"
      onClick={() => window.print()}
      className="inline-flex h-12 items-center justify-center gap-2 rounded-xl bg-brand-black px-6 text-[15px] font-semibold text-white transition-colors hover:bg-brand-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-gold"
      data-receipt-print
    >
      <Printer aria-hidden="true" className="size-[18px]" strokeWidth={1.75} />
      Print / Save as PDF
    </button>
  );
}
