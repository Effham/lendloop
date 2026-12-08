import { expect, test } from "@playwright/test";

// What anyone can see and do without signing in.

test("landing page shows the pitch and live tools by name and category only", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Borrow what you need");
  const live = page.locator("#available");
  await expect(live.getByRole("heading", { name: "Tools on the board right now" })).toBeVisible();
  await expect(live.getByRole("listitem").first()).toBeVisible();
  // Data minimisation: no lender names, descriptions or emails for signed-out visitors.
  await expect(live).not.toContainText(/Lent by|@/);
});

test("sign-in modal opens from the URL, switches forms and closes with Escape", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Sign in to lend or borrow" }).first().click();
  await expect(page).toHaveURL(/auth=sign-in/);
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("heading", { name: /sign in to lendloop/i })).toBeVisible();
  await dialog.getByRole("button", { name: "Create account" }).click();
  await expect(page).toHaveURL(/auth=sign-up/);
  await expect(dialog.getByRole("heading", { name: /create your account/i })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(page).not.toHaveURL(/auth=/);
});

test("app pages send signed-out visitors to the sign-in modal and back", async ({ page }) => {
  for (const path of ["/tools", "/listings", "/requests", "/incoming", "/admin"]) {
    await page.goto(path);
    await expect(page).toHaveURL(`/?auth=sign-in&next=${encodeURIComponent(path)}`);
    await expect(page.getByRole("dialog")).toBeVisible();
  }
});

test("security headers are set on every page", async ({ request }) => {
  const res = await request.get("/");
  const h = res.headers();
  expect(h["content-security-policy"]).toContain("frame-ancestors 'none'");
  expect(h["x-frame-options"]).toBe("DENY");
  expect(h["x-content-type-options"]).toBe("nosniff");
  expect(h["referrer-policy"]).toBe("strict-origin-when-cross-origin");
  expect(h["strict-transport-security"]).toContain("max-age=");
  expect(h["x-powered-by"]).toBeUndefined();
});
