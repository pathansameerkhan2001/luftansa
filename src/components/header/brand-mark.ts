/**
 * Header brand settings (pure, no JSX): usable from the header and from tests.
 */

import { STORE_NAME } from "@/data/store";

/** The brand name shown beside the logo artwork in the header: the store-wide customer-facing name. */
export const HEADER_BRAND_NAME = STORE_NAME;

/**
 * Non-destructive display window onto the original logo (1183×1600): the
 * hummingbird-and-flowers artwork only. The wordmark below it is left out
 * because the brand name is set beside the mark in type.
 *
 * Measured ink bands in the source image (px):
 *   hummingbird + flowers  y 242–951,  x 235–1018   ← this window, plus 20px of air on every side
 *   "Luftansa" wordmark    y 1110–1262
 *   "FRAGRANCE CRAFT HUB"  y 1310–1368
 *
 * The S3 file is never altered or redrawn: the full image is loaded and
 * positioned inside an overflow-hidden frame of fixed size (no layout shift).
 */
export const LOGO_MARK_WINDOW = { x: 215, y: 222, width: 823, height: 749 } as const;
