import { defineConfig, devices } from "@playwright/test";
import { existsSync } from "node:fs";

// End-to-end tests against the running app. Unit and access tests live in convex/ and lib/ (vitest).
// Keys come from .env.local, the same file the app reads.
if (existsSync(".env.local")) process.loadEnvFile(".env.local");

const baseURL = process.env.E2E_BASE_URL ?? "http://localhost:3000";
// Signed-in tests need a Clerk test user. Without one, only the public tests run.
const signedIn = !!process.env.E2E_CLERK_USER_EMAIL;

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
    ...(signedIn
      ? [
          { name: "auth", testMatch: /auth\.setup\.ts/ },
          {
            name: "signed-in",
            testMatch: /signed-in\.spec\.ts/,
            dependencies: ["auth"],
            use: { storageState: "playwright/.clerk/user.json" },
          },
        ]
      : []),
  ],
});
