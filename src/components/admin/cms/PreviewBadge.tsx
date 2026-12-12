/**
 * Corner label inside an admin preview frame, saying which version is shown.
 * Fixed and out of the page flow, so the storefront layout under it is exactly
 * what visitors get.
 */
export function PreviewBadge({ version, unsaved = false }: { version: "draft" | "live"; unsaved?: boolean }) {
  const live = version === "live";
  return (
    <p
      role="note"
      data-preview-badge={version}
      className={`pointer-events-none fixed bottom-3 left-3 z-[100] rounded-full px-3 py-1.5 text-[11px] font-semibold tracking-[0.08em] uppercase shadow-lg ring-1 ${
        live ? "bg-emerald-700 text-white ring-emerald-900/30" : "bg-amber-100 text-amber-950 ring-amber-500/50"
      }`}
    >
      {live ? "Live now · what visitors see" : unsaved ? "Draft preview · unsaved changes · not live" : "Saved draft · not live yet"}
    </p>
  );
}
