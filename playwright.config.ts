import { defineConfig, devices } from "@playwright/test";
import { existsSync } from "node:fs";

// End-to-end tests against the running app. Unit and access tests live in convex/ and lib/ (vitest).
// Keys come from .env.local, the same file the app reads.
if (existsSync(".env.local")) process.loadEnvFile(".env.local");

const baseURL = process.env.E2E_BASE_URL ?? "http://localhost:3000";

export default defineConfig({
  testDir: "e2e",
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: [["list"], ["html", { open: "never", outputFolder: "playwright-report" }]],
  use: { baseURL, trace: "retain-on-failure", ...devices["Desktop Chrome"] },
  webServer: {
    command: "npm run dev",
    url: baseURL,
    reuseExistingServer: true,
    timeout: 120_000,
  },
  projects: [
    { name: "public", testMatch: /public\.spec\.ts/ },
    // auth.setup.ts creates the Clerk test users if needed, seeds demo data and signs them in.
    { name: "auth", testMatch: /auth\.setup\.ts/, teardown: "cleanup" },
    // Runs once every test that needs a signed-in user has finished.
    { name: "cleanup", testMatch: /cleanup\.teardown\.ts/ },
    // A regular user's journeys.
    {
      name: "signed-in",
      testMatch: /signed-in\.spec\.ts/,
      dependencies: ["auth"],
      use: { storageState: "playwright/.clerk/user.json" },
    },
    // Lender and admin journeys: each test opens one browser session per role.
    { name: "roles", testMatch: /roles\.spec\.ts/, dependencies: ["auth"] },
  ],
});
