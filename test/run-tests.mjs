import { createJiti } from "jiti";
import { fileURLToPath } from "node:url";
import path from "node:path";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const emptyPath = path.join(__dirname, "empty.js");

const jiti = createJiti(import.meta.url, {
  // Components (.tsx) can be rendered with react-dom/server in tests (React's automatic JSX runtime).
  jsx: { runtime: "automatic" },
  alias: {
    "server-only": emptyPath,
    "@": path.join(__dirname, "..", "src"),
  },
});

console.log("Loading product-db.test.ts via jiti with server-only stubbed...");
await jiti.import("./product-db.test.ts");

console.log("\nLoading storefront-bridge.test.ts via jiti...");
await jiti.import("./storefront-bridge.test.ts");

console.log("\nLoading upload-workflow.test.ts via jiti...");
await jiti.import("./upload-workflow.test.ts");

console.log("\nLoading dynamic-product-management.test.ts via jiti...");
await jiti.import("./dynamic-product-management.test.ts");

console.log("\nLoading catalogue-sync.test.ts via jiti...");
await jiti.import("./catalogue-sync.test.ts");

console.log("\nLoading product-experience.test.ts via jiti...");
await jiti.import("./product-experience.test.ts");

console.log("\nLoading cms-foundation.test.ts via jiti...");
await jiti.import("./cms-foundation.test.ts");

console.log("\nLoading homepage-cms.test.ts via jiti...");
await jiti.import("./homepage-cms.test.ts");

console.log("\nLoading announcement-bar.test.ts via jiti...");
await jiti.import("./announcement-bar.test.ts");

console.log("\nLoading preview-isolation.test.ts via jiti...");
await jiti.import("./preview-isolation.test.ts");

console.log("\nLoading excel-import.test.ts via jiti...");
await jiti.import("./excel-import.test.ts");

console.log("\nLoading product-sections.test.ts via jiti...");
await jiti.import("./product-sections.test.ts");

console.log("\nLoading reels.test.ts via jiti...");
await jiti.import("./reels.test.ts");

console.log("\nLoading brand-story.test.ts via jiti...");
await jiti.import("./brand-story.test.ts");

console.log("\nLoading home-collections.test.ts via jiti...");
await jiti.import("./home-collections.test.ts");

console.log("\nLoading trust-tags.test.ts via jiti...");
await jiti.import("./trust-tags.test.ts");

console.log("\nLoading our-story.test.ts via jiti...");
await jiti.import("./our-story.test.ts");

console.log("\nLoading site-polish.test.ts via jiti...");
await jiti.import("./site-polish.test.ts");

console.log("\nLoading collections-nav.test.ts via jiti...");
await jiti.import("./collections-nav.test.ts");

console.log("\nLoading fragrance-notes.test.ts via jiti...");
await jiti.import("./fragrance-notes.test.ts");

console.log("\nLoading media-images.test.ts via jiti...");
await jiti.import("./media-images.test.ts");

console.log("\nLoading product-page-enhancements.test.ts via jiti...");
await jiti.import("./product-page-enhancements.test.ts");

console.log("\nLoading problem-solution.test.ts via jiti...");
await jiti.import("./problem-solution.test.ts");

console.log("\nLoading default-size.test.ts via jiti...");
await jiti.import("./default-size.test.ts");

console.log("\nLoading explore-notes.test.ts via jiti...");
await jiti.import("./explore-notes.test.ts");

console.log("\nLoading hero-features.test.ts via jiti...");
await jiti.import("./hero-features.test.ts");

console.log("\nLoading site-chrome.test.ts via jiti...");
await jiti.import("./site-chrome.test.ts");

console.log("\nLoading checkout.test.ts via jiti...");
await jiti.import("./checkout.test.ts");

console.log("\nLoading buy-now.test.ts via jiti...");
await jiti.import("./buy-now.test.ts");

console.log("\nLoading order-lifecycle.test.ts via jiti...");
await jiti.import("./order-lifecycle.test.ts");

console.log("\nLoading admin-orders.test.ts via jiti...");
await jiti.import("./admin-orders.test.ts");

console.log("\nLoading admin-dashboard.test.ts via jiti...");
await jiti.import("./admin-dashboard.test.ts");

console.log("\nLoading receipt.test.ts via jiti...");
await jiti.import("./receipt.test.ts");

console.log("\nLoading footer.test.ts via jiti...");
await jiti.import("./footer.test.ts");

console.log("\nLoading policy-pages.test.ts via jiti...");
await jiti.import("./policy-pages.test.ts");

console.log("\nLoading stage6.test.ts via jiti...");
await jiti.import("./stage6.test.ts");

console.log("\nLoading stage7.test.ts via jiti...");
await jiti.import("./stage7.test.ts");

console.log("\nLoading wholesale.test.ts via jiti...");
await jiti.import("./wholesale.test.ts");

console.log("\nLoading motion-performance.test.ts via jiti...");
await jiti.import("./motion-performance.test.ts");

console.log("\nLoading botanical.test.ts via jiti...");
await jiti.import("./botanical.test.ts");

console.log("\nLoading hero-video.test.ts via jiti...");
await jiti.import("./hero-video.test.ts");
