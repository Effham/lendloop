import { createClerkClient } from "@clerk/backend";
import { clerk, clerkSetup } from "@clerk/testing/playwright";
import { expect, test as setup, type Page } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { ADMIN, USER } from "./users";

// Runs before the signed-in tests, on any fresh clone, with nothing to click:
// 1. makes sure two test users exist in *your* Clerk development app (creates them if missing):
//    a regular user and an admin,
// 2. loads the demo data so there are tools to borrow,
// 3. signs each in through Clerk's Backend API (no email code), sets their role in Convex with
//    the same internal command the README uses, and saves each session.
// `+clerk_test` addresses never receive real email. Production keys are refused.
setup.describe.configure({ mode: "serial" });

const convex = (...args: string[]) => execFileSync("npx", ["convex", "run", ...args], { stdio: "inherit" });

setup("prepare the test users and demo data", async () => {
  const secretKey = process.env.CLERK_SECRET_KEY ?? "";
  if (!secretKey.startsWith("sk_test_")) {
    throw new Error("End-to-end tests run against a Clerk development instance only (CLERK_SECRET_KEY must start with sk_test_).");
  }
  const clerkApi = createClerkClient({ secretKey });
  for (const u of [USER, ADMIN]) {
    const { data } = await clerkApi.users.getUserList({ emailAddress: [u.email] });
    if (data.length === 0) {
      await clerkApi.users.createUser({
        emailAddress: [u.email],
        firstName: u.first,
        lastName: u.last,
        skipPasswordRequirement: true,
      });
    }
  }
  convex("seed:run");
  convex("seed:clearTestData"); // start clean, even after a run that crashed midway
  await clerkSetup();
});

async function signIn(page: Page, email: string) {
  await page.goto("/");
  await clerk.signIn({ page, emailAddress: email });
  // The first signed-in page load creates the user's row in Convex.
  await page.goto("/tools");
  await expect(page.getByRole("heading", { name: "All tools" })).toBeVisible();
}

setup("sign in the regular user", async ({ page }) => {
  await signIn(page, USER.email);
  convex("users:setRole", JSON.stringify({ email: USER.email, role: "user" }));
  await page.context().storageState({ path: USER.state });
});

setup("sign in the admin", async ({ page }) => {
  await signIn(page, ADMIN.email);
  convex("users:setRole", JSON.stringify({ email: ADMIN.email, role: "admin" }));
  // No reload: Convex pushes the new role to the open page, and the Admin tab appears.
  await expect(page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Admin" })).toBeVisible();
  await page.context().storageState({ path: ADMIN.state });
});
