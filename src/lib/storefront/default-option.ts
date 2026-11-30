/**
 * The size a product is shown with and pre-selected at, everywhere on the
 * storefront (pure; safe in server and client code).
 *
 *   1. 30 ml, when the product offers it;
 *   2. otherwise the product's smallest size;
 *   3. sizes that are sold out (stock configured as 0) are skipped while
 *      another size is in stock;
 *   4. when no option's size can be read, the first configured option (as before).
 *
 * Only the default changes: every size stays selectable, and the option it
 * returns carries its own price, MRP and ID, so whatever shows or orders the
 * selection uses that size's real details.
 */

/** The size customers see first. */
export const PREFERRED_SIZE_ML = 30;

export interface SizedOption {
  label: string;
  /** Numeric size and unit, when known (e.g. 30 + "ml"). */
  capacity?: number;
  unit?: string;
  /** Configured stock; 0 = sold out, undefined = not configured. */
  stockQuantity?: number;
}

const ML_PER_OZ = 29.5735;

/**
 * Comparable size of an option: millilitres for ml/oz, the plain amount for
 * other units (g, pieces...). Falls back to reading the label ("30 ml",
 * "30ML", "8 ml roll-on"). Undefined when the size cannot be read.
 */
export function optionSize(o: SizedOption): { value: number; ml: boolean } | undefined {
  if (o.capacity !== undefined && Number.isFinite(o.capacity) && o.capacity > 0) {
    const unit = (o.unit ?? "ml").toLowerCase();
    if (unit === "ml") return { value: o.capacity, ml: true };
    if (unit === "oz") return { value: o.capacity * ML_PER_OZ, ml: true };
    return { value: o.capacity, ml: false };
  }
  const m = /(\d+(?:\.\d+)?)\s*ml\b/i.exec(o.label);
  return m ? { value: Number(m[1]), ml: true } : undefined;
}

/** The option to show and pre-select by default (see above); undefined only when there are no options. */
export function defaultOption<O extends SizedOption>(options: readonly O[]): O | undefined {
  if (options.length === 0) return undefined;
  const inStock = options.filter((o) => o.stockQuantity !== 0);
  const pool = inStock.length > 0 ? inStock : options;
  const sized = pool.map((o) => ({ o, size: optionSize(o) })).filter((e): e is { o: O; size: NonNullable<ReturnType<typeof optionSize>> } => Boolean(e.size));
  if (sized.length === 0) return pool[0];
  const preferred = sized.find((e) => e.size.ml && Math.abs(e.size.value - PREFERRED_SIZE_ML) < 0.5);
  if (preferred) return preferred.o;
  // Smallest; the first configured one on a tie.
  return sized.reduce((min, e) => (e.size.value < min.size.value ? e : min)).o;
}
