/**
 * Unsaved admin changes passed to an admin preview page in its URL
 * (`?form=…`), so the preview updates as the administrator edits, before
 * anything is saved. Pure (browser and server): base64url of UTF-8 JSON.
 *
 * The preview pages are admin-only, never cached and never indexed, and they
 * validate every value with the module's own schema before rendering it, so a
 * hand-edited URL can at most preview content the admin could have saved.
 */

/** Longest `form` value accepted (a hero payload is well under 2 KB). */
export const PREVIEW_FORM_MAX_LENGTH = 8000;

export function encodePreviewForm(value: unknown): string {
  const bytes = new TextEncoder().encode(JSON.stringify(value));
  let binary = "";
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** The decoded object, or null for anything missing, too long or malformed. */
export function decodePreviewForm(param: string | undefined): Record<string, unknown> | null {
  if (!param || param.length > PREVIEW_FORM_MAX_LENGTH || !/^[A-Za-z0-9_-]+$/.test(param)) return null;
  try {
    const binary = atob(param.replace(/-/g, "+").replace(/_/g, "/"));
    const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
    const value: unknown = JSON.parse(new TextDecoder().decode(bytes));
    return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}
