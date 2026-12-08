import { configDefaults, defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "edge-runtime",
    // e2e/ holds Playwright specs, run with `npm run test:e2e`.
    exclude: [...configDefaults.exclude, "e2e/**"],
    server: { deps: { inline: ["convex-test"] } },
  },
});
