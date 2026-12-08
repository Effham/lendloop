import { createClerkClient } from "@clerk/backend";
import { clerk, clerkSetup } from "@clerk/testing/playwright";
import { expect, test as setup } from "@playwright/test";
import { execSync } from "node:child_process";

// Runs before the signed-in tests, on any fresh clone, with nothing to click:
// 1. makes sure the test user exists in *your* Clerk development app (creates it if missing),
// 2. loads the demo data so there are tools to borrow,
// 3. signs the user in through Clerk's Backend API (no email code) and saves the session.
// `+clerk_test` addresses never receive real email. Production keys are refused.
setup.describe.configure({ mode: "serial" });

const email = process.env.E2E_CLERK_USER_EMAIL ?? "lendloop+clerk_test@example.com";

setup("prepare the test user and demo data", async () => {
  const secretKey = process.env.CLERK_SECRET_KEY ?? "";
  if (!secretKey.startsWith("sk_test_")) {
    throw new Error("End-to-end tests run against a Clerk development instance only (CLERK_SECRET_KEY must start with sk_test_).");
  }
  const clerkApi = createClerkClient({ secretKey });
  const { data } = await clerkApi.users.getUserList({ emailAddress: [email] });
  if (data.length === 0) {
    await clerkApi.users.createUser({
      emailAddress: [email],
      firstName: "Test",
      lastName: "Neighbour",
      skipPasswordRequirement: true,
    });
  }
  execSync("npx convex run seed:run", { stdio: "inherit" });
  await clerkSetup();
});

setup("sign in the test user", async ({ page }) => {
  await page.goto("/");
  await clerk.signIn({ page, emailAddress: email });
  await page.goto("/tools");
  await expect(page.getByRole("heading", { name: "All tools" })).toBeVisible();
  await page.context().storageState({ path: "playwright/.clerk/user.json" });
});
