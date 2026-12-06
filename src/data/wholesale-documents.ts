/**
 * Quality & Infrastructure: photographs and documents shown on the Fragrance
 * Oils Wholesale page.
 *
 * EMPTY until Luftansa supplies the actual documents. Nothing here may be
 * invented, assumed or paraphrased into a stronger claim: no ISO or other
 * certifications, licences, approvals, laboratory reports or certificate
 * numbers unless the real document has been uploaded and checked.
 *
 * To add one:
 *   1. Upload the photograph or a scan of the document in Admin → Media Library.
 *   2. Add an entry below with its media key, a factual title, and who checked
 *      the original document and when (`verified`). Entries without
 *      `verified` are never shown.
 *
 * While the list is empty (or nothing is verified), the page shows a neutral
 * "Documentation available on request" message instead.
 */

export type WholesaleDocumentKind = "infrastructure" | "certificate" | "business-document" | "operations";

export interface WholesaleDocument {
  kind: WholesaleDocumentKind;
  /** Factual title, worded exactly as the document states it. */
  title: string;
  /** Optional short factual description (no claims beyond the document itself). */
  description?: string;
  /** Media Library key of the photograph or document scan. */
  imageKey: string;
  imageAlt: string;
  /** Who checked the original document, and when (ISO date). Required for an entry to be shown. */
  verified?: { by: string; on: string };
}

export const WHOLESALE_DOCUMENTS: readonly WholesaleDocument[] = [];

/** Only entries whose original document has been checked (pure). */
export function verifiedWholesaleDocuments(list: readonly WholesaleDocument[] = WHOLESALE_DOCUMENTS): WholesaleDocument[] {
  return list.filter((d) => Boolean(d.verified?.by.trim() && d.verified.on.trim() && d.imageKey.trim() && d.title.trim()));
}
