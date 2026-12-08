import { clerk, clerkSetup } from "@clerk/testing/playwright";
import { expect, test as setup } from "@playwright/test";

// Signs the test user in once through Clerk's Backend API (no email code needed) and saves
// the session for the signed-in tests. The user must already exist in your Clerk app.
setup.describe.configure({ mode: "serial" });

setup("sign in the test user", async ({ page }) => {
  await clerkSetup();
  await page.goto("/");
  await clerk.signIn({ page, emailAddress: process.env.E2E_CLERK_USER_EMAIL! });
  await page.goto("/tools");
  await expect(page.getByRole("heading", { name: "All tools" })).toBeVisible();
  await page.context().storageState({ path: "playwright/.clerk/user.json" });
});
