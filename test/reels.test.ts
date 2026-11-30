import assert from "node:assert/strict";
import type { DynamoDBDocumentClient } from "@aws-sdk/lib-dynamodb";
// Loaded through the "@" alias so it shares one AWS SDK instance with the services under test.
import { InMemoryDynamoClient } from "@/../test/helpers/in-memory-dynamo";
import {
  isInstagramProfileUrl, isInstagramReelUrl, MAX_REELS, REELS_MODULE, REELS_SECTION_DEFAULT, REELS_SECTION_MODULE, reelPayloadSchema,
  reelsSectionPayloadSchema, resolveReelsSection,
} from "@/lib/cms/modules/reels";
import { CMS_MODULES, getCmsModule } from "@/lib/cms/registry";
import { resolvePublished } from "@/lib/cms/published";
import { createEntry, deleteEntry, listEntries, publishEntry, reorderEntries, unpublishEntry } from "@/lib/cms/service";
import { AuditService } from "@/lib/db/audit";
import { Repository, ValidationError } from "@/lib/db/repository";
import { findUsage } from "@/lib/media/library";

console.log("--- Testing Phase 4: Instagram Reels CMS ---");

/** Media a Reel referenced before the form was simplified (video + poster). */
const VIDEO = "videos/2026-11/black-velvet.mp4";
const POSTER = "general/2026-11/black-velvet-poster.jpg";
const LEGACY_MEDIA = { video: { source: "upload", key: VIDEO }, poster: { key: POSTER, alt: "Black Velvet bottle on velvet" } };
const reel = (title: string, extra: Record<string, unknown> = {}) => ({
  title,
  caption: "A warm evening trail.",
  fragranceName: "Black Velvet",
  instagramUrl: "https://www.instagram.com/reel/C1a2B3c4D5e/",
  ...extra,
});
const NO_PRODUCTS = new Map<string, { href: string; name: string }>();

console.log("1. Link validation...");
{
  for (const ok of ["https://www.instagram.com/reel/C1a2B3c4D5e/", "https://instagram.com/reels/C1a2B3c4D5e", "https://www.instagram.com/p/C1a2B3c4D5e/"]) assert.ok(isInstagramReelUrl(ok), ok);
  for (const bad of ["http://www.instagram.com/reel/C1a2B3c4D5e/", "https://www.instagram.com.evil.com/reel/C1a2B3c4D5e/", "https://www.instagram.com/luftansa/", "javascript:alert(1)", "https://user:pw@www.instagram.com/reel/C1a2B3c4D5e/", ""]) {
    assert.ok(!isInstagramReelUrl(bad), `reel ${bad}`);
  }
  assert.ok(isInstagramProfileUrl("https://www.instagram.com/luftansa.perfumes/"));
  assert.ok(!isInstagramProfileUrl("https://www.instagram.com/reel/"), "not a profile");
  assert.ok(!isInstagramProfileUrl("https://twitter.com/luftansa"));
  console.log("   ✓ Instagram Reel and profile links only");
}

console.log("2. Reel content validation...");
{
  // Only the five fields: title + Instagram link required; caption, fragrance name, product optional.
  assert.deepEqual(reelPayloadSchema.parse(reel("Black Velvet, after dark", { productId: "black-velvet" })), {
    title: "Black Velvet, after dark", caption: "A warm evening trail.", fragranceName: "Black Velvet", instagramUrl: "https://www.instagram.com/reel/C1a2B3c4D5e/", productId: "black-velvet",
  });
  const minimal = reelPayloadSchema.parse({ title: "T", instagramUrl: "https://www.instagram.com/reel/C1a2B3c4D5e/", caption: "", fragranceName: "" });
  assert.deepEqual(minimal, { title: "T", caption: undefined, fragranceName: undefined, instagramUrl: "https://www.instagram.com/reel/C1a2B3c4D5e/" }, "no video, poster or other field needed");
  assert.ok(reelPayloadSchema.safeParse(reel("x".repeat(80), { caption: "c".repeat(200), fragranceName: "f".repeat(80) })).success, "limits are inclusive");
  const invalid: [string, Record<string, unknown>][] = [
    ["title required", { title: "" }],
    ["title max 80", { title: "x".repeat(81) }],
    ["caption max 200", { caption: "x".repeat(201) }],
    ["fragrance name max 80", { fragranceName: "x".repeat(81) }],
    ["instagram link required", { instagramUrl: "" }],
    ["instagram link must be Instagram", { instagramUrl: "https://example.com/reel/1" }],
    ["instagram link max 300", { instagramUrl: `https://www.instagram.com/reel/${"A".repeat(300)}/` }],
    ["product must be a product id", { productId: "Not An Id!" }],
    ["unknown fields refused", { rating: 5 }],
  ];
  for (const [label, patch] of invalid) assert.ok(!reelPayloadSchema.safeParse(reel("T", patch)).success, label);
  // Reels saved before the simplification (with a video and poster) stay valid; those fields are dropped.
  const legacy = reelPayloadSchema.parse(reel("Old", LEGACY_MEDIA));
  assert.ok(!("video" in legacy) && !("poster" in legacy), "legacy video/poster dropped");
  assert.ok(reelPayloadSchema.safeParse(reel("Old", { video: { source: "url", url: "http://bad" }, poster: {} })).success, "even invalid legacy media no longer blocks a Reel");
  const noProfile = reelsSectionPayloadSchema.parse({ heading: "Moments", instagramProfileUrl: "" });
  assert.deepEqual([noProfile.heading, noProfile.instagramProfileUrl], ["Moments", undefined], "empty profile link is 'not set'");
  assert.ok(!reelsSectionPayloadSchema.safeParse({ heading: "", subtitle: "x" }).success, "heading required");
  console.log("   ✓ five fields only: required title/link, lengths, Instagram link, optional product; legacy video/poster dropped");
}

console.log("3. What the homepage shows...");
{
  const published = (items: { id: string; payload: unknown }[]) => ({ source: "cms" as const, items });
  const fallbackSection = { source: "fallback" as const, items: [{ id: "default-0", payload: REELS_SECTION_DEFAULT }] };
  const reels = published([{ id: "r1", payload: reel("First", LEGACY_MEDIA) }, { id: "r2", payload: reel("Second", { productId: "black-velvet" }) }]);

  const view = resolveReelsSection(fallbackSection, reels, new Map([["black-velvet", { href: "/products/black-velvet", name: "Black Velvet" }]]))!;
  assert.equal(view.heading, REELS_SECTION_DEFAULT.heading, "default text until the admin saves the section");
  assert.deepEqual(view.reels.map((r) => r.id), ["r1", "r2"], "CMS order kept; an older Reel with video/poster still shows");
  assert.deepEqual(view.reels[0], { id: "r1", title: "First", caption: "A warm evening trail.", fragranceName: "Black Velvet", instagramUrl: "https://www.instagram.com/reel/C1a2B3c4D5e/", product: undefined }, "only the five fields reach the homepage");
  assert.deepEqual(view.reels[1].product, { href: "/products/black-velvet", name: "Black Velvet" }, "linked active product: Shop link");
  assert.equal(resolveReelsSection(fallbackSection, reels, NO_PRODUCTS)!.reels[1].product, undefined, "hidden/missing product: no Shop link");

  const custom = resolveReelsSection(published([{ id: "main", payload: { heading: "The Fragrance Edit", subtitle: "Watch.", instagramProfileUrl: "https://www.instagram.com/luftansa/" } }]), reels, NO_PRODUCTS)!;
  assert.deepEqual([custom.heading, custom.subtitle, custom.instagramProfileUrl], ["The Fragrance Edit", "Watch.", "https://www.instagram.com/luftansa/"]);

  assert.equal(resolveReelsSection(published([]), reels, NO_PRODUCTS), null, "section deactivated → hidden");
  assert.equal(resolveReelsSection(fallbackSection, published([]), NO_PRODUCTS), null, "no active Reels → hidden");
  assert.equal(resolveReelsSection(fallbackSection, { source: "fallback", items: [] }, NO_PRODUCTS), null, "database unavailable → hidden");
  const broken = resolveReelsSection(fallbackSection, published([{ id: "bad", payload: { title: "x" } }, { id: "ok", payload: reel("Fine") }]), NO_PRODUCTS)!;
  assert.deepEqual(broken.reels.map((r) => r.id), ["ok"], "invalid stored Reel skipped, never rendered broken");
  assert.equal(resolveReelsSection(fallbackSection, published([{ id: "bad", payload: {} }]), NO_PRODUCTS), null, "only invalid Reels → hidden");
  console.log("   ✓ default text, order, legacy Reels, five fields only, Shop link only when active; hidden when off, empty or failing");
}

console.log("4. CMS workflow (create, activate, deactivate, order, delete)...");
await (async () => {
  // Compared by id (the test loader may load the module file twice via different import paths).
  assert.ok(CMS_MODULES.some((m) => m.id === "reels") && CMS_MODULES.some((m) => m.id === "reels-section"), "registered (admin API + Media Library usage)");
  assert.deepEqual([getCmsModule("reels")?.kind, getCmsModule("reels")?.maxEntries, getCmsModule("reels-section")?.kind], ["list", MAX_REELS, "singleton"]);
  const client = new InMemoryDynamoClient();
  const repo = new Repository(client as unknown as DynamoDBDocumentClient, "luftansa-test");
  const audit = new AuditService(repo);
  const ctx = { repo, audit, actorEmail: "admin@luftansa.local" };

  const a = await createEntry(ctx, REELS_MODULE, { draft: reel("First") });
  const b = await createEntry(ctx, REELS_MODULE, { draft: reel("Second") });
  assert.deepEqual([a.displayOrder, b.displayOrder], [0, 1], "new Reels go to the end");
  await assert.rejects(() => createEntry(ctx, REELS_MODULE, { draft: reel("Bad", { instagramUrl: "nope" }) }), (e: unknown) => e instanceof ValidationError, "server validates");

  const pubA = await publishEntry(ctx, REELS_MODULE, a.id, a.version);
  await publishEntry(ctx, REELS_MODULE, b.id, b.version);
  let shown = resolvePublished(await listEntries(repo, REELS_MODULE), [], new Date());
  assert.deepEqual(shown.items.map((i) => (i.payload as { title: string }).title), ["First", "Second"]);

  await unpublishEntry(ctx, REELS_MODULE, a.id, pubA.version);
  shown = resolvePublished(await listEntries(repo, REELS_MODULE), [], new Date());
  assert.deepEqual(shown.items.map((i) => (i.payload as { title: string }).title), ["Second"], "inactive Reel not shown");

  const [ea, eb] = (await listEntries(repo, REELS_MODULE)).sort((x, y) => x.displayOrder - y.displayOrder);
  const reordered = await reorderEntries(ctx, REELS_MODULE, [{ id: eb.id, version: eb.version }, { id: ea.id, version: ea.version }]);
  assert.deepEqual(reordered.sort((x, y) => x.displayOrder - y.displayOrder).map((e) => (e.draft as { title: string }).title), ["Second", "First"], "reordered");

  // Saving or activating a Reel stores only the five fields: a legacy video/poster sent by an old
  // client (or still in an older Reel) is dropped, so it no longer ties up Media Library files.
  const legacy = await createEntry(ctx, REELS_MODULE, { draft: reel("Legacy", LEGACY_MEDIA) });
  assert.ok(!("video" in legacy.draft) && !("poster" in legacy.draft), "stored without video/poster");
  assert.deepEqual(await findUsage(repo, POSTER, CMS_MODULES), [], "poster no longer reported as used by a Reel");
  assert.deepEqual(await findUsage(repo, VIDEO, CMS_MODULES), [], "video no longer reported as used by a Reel");
  const legacyNow = (await listEntries(repo, REELS_MODULE)).find((e) => e.id === legacy.id)!;
  await deleteEntry(ctx, REELS_MODULE, legacy.id, legacyNow.version);

  const current = (await listEntries(repo, REELS_MODULE)).find((e) => e.id === a.id)!;
  await deleteEntry(ctx, REELS_MODULE, a.id, current.version);
  assert.deepEqual((await listEntries(repo, REELS_MODULE)).map((e) => e.id), [b.id], "deleted");

  // Section record: one only; deactivating hides the section.
  const s = await createEntry(ctx, REELS_SECTION_MODULE, { draft: { heading: "The Fragrance Edit" } });
  await assert.rejects(() => createEntry(ctx, REELS_SECTION_MODULE, { draft: { heading: "Again" } }));
  const sp = await publishEntry(ctx, REELS_SECTION_MODULE, s.id, s.version);
  await unpublishEntry(ctx, REELS_SECTION_MODULE, s.id, sp.version);
  const sectionAfter = resolvePublished(await listEntries(repo, REELS_SECTION_MODULE), [REELS_SECTION_DEFAULT], new Date());
  const reelsAfter = resolvePublished(await listEntries(repo, REELS_MODULE), [], new Date());
  assert.equal(resolveReelsSection(sectionAfter, reelsAfter, NO_PRODUCTS), null, "hidden section stays hidden even with active Reels");

  // Limit.
  for (let i = (await listEntries(repo, REELS_MODULE)).length; i < MAX_REELS; i++) await createEntry(ctx, REELS_MODULE, { draft: reel(`R${i}`) });
  await assert.rejects(() => createEntry(ctx, REELS_MODULE, { draft: reel("One too many") }), (e: unknown) => e instanceof ValidationError, `at most ${MAX_REELS}`);
  console.log("   ✓ create/validate, activate/deactivate, reorder, delete, legacy media dropped, section hide, 24-Reel limit");
})();

console.log("--- Instagram Reels tests passed ---");
