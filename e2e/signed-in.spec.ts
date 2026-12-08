import { expect, test, type Page } from "@playwright/test";

// The signed-in journeys, run as the Clerk test user from auth.setup.ts against seeded data
// (`npx convex run seed:run`). Each test cleans up after itself, so the suite can run repeatedly.

const day = (offset: number) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);
const unique = (label: string) => `${label} ${Date.now().toString(36)}`;

// The card for a tool: the smallest block holding both its heading and the given text.
const card = (page: Page, name: string, text: string | RegExp) =>
  page
    .locator("div")
    .filter({ has: page.getByRole("heading", { name, exact: true }) })
    .filter({ hasText: text })
    .last();

async function openBorrowDialog(page: Page) {
  await page.goto("/tools");
  const button = page.getByRole("button", { name: /Request to borrow/ }).first();
  await expect(button).toBeVisible();
  await button.click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByText("Request to borrow")).toBeVisible();
  return dialog;
}

test("the header nav moves between every signed-in page", async ({ page }) => {
  await page.goto("/tools");
  for (const [link, heading] of [
    ["My listings", "My listings"],
    ["My requests", "My requests"],
    ["Incoming requests", "Incoming requests"],
    ["All tools", "All tools"],
  ]) {
    await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: link }).click();
    await expect(page.getByRole("heading", { level: 1, name: heading })).toBeVisible();
    await expect(page.getByRole("link", { name: link })).toHaveAttribute("aria-current", "page");
  }
});

test("category filter shows only that category, and All brings everything back", async ({ page }) => {
  await page.goto("/tools");
  await expect(page.getByRole("heading", { level: 3 }).first()).toBeVisible();
  const total = await page.getByRole("heading", { level: 3 }).count();
  await page.getByRole("group", { name: "Filter by category" }).getByRole("button", { name: "camping" }).click();
  await expect(page.getByRole("button", { name: "camping" })).toHaveAttribute("aria-pressed", "true");
  // Once leaving cards have faded out, every card left carries the camping tag.
  await expect
    .poll(async () => {
      const shown = await page.getByRole("heading", { level: 3 }).count();
      const camping = await page.locator("main .grid").getByText(/^camping$/i).count();
      return shown > 0 && shown === camping && shown < total;
    })
    .toBe(true);
  await page.getByRole("button", { name: "All", exact: true }).click();
  await expect(page.getByRole("heading", { level: 3 })).toHaveCount(total);
});

test("borrow dialog: Escape closes it, and the browser blocks an end date before the start", async ({ page }) => {
  let dialog = await openBorrowDialog(page);
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();

  dialog = await openBorrowDialog(page);
  await dialog.getByLabel("From").fill(day(5));
  await dialog.getByLabel("Until").fill(day(2));
  await dialog.getByRole("button", { name: "Send request" }).click();
  await expect(dialog).toBeVisible();
  expect(await dialog.getByLabel("Until").evaluate((el: HTMLInputElement) => el.validity.valid)).toBe(false);
});

test("request a tool, see it pending under My requests, then withdraw it", async ({ page }) => {
  // Withdraw anything an interrupted earlier run left pending (the app allows one per tool).
  await page.goto("/requests");
  await expect(page.getByRole("heading", { level: 1, name: "My requests" })).toBeVisible();
  const leftovers = page.getByRole("button", { name: "Withdraw request" });
  while ((await leftovers.count()) > 0) {
    const before = await leftovers.count();
    await leftovers.first().click();
    await expect(leftovers).toHaveCount(before - 1);
  }

  const dialog = await openBorrowDialog(page);
  const tool = (await dialog.getByRole("heading", { level: 2 }).textContent())!.trim();
  await dialog.getByLabel("From").fill(day(40));
  await dialog.getByLabel("Until").fill(day(41));
  await dialog.getByPlaceholder("Optional note to the lender").fill("End-to-end test, please ignore");
  await dialog.getByRole("button", { name: "Send request" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText("Request sent. Track it under My requests.")).toBeVisible();

  await page.getByRole("link", { name: "My requests" }).click();
  const pending = card(page, tool, "Withdraw request");
  await expect(pending).toContainText("pending");
  await pending.getByRole("button", { name: "Withdraw request" }).click();
  await expect(card(page, tool, /cancelled/i)).toBeVisible();
});

test("list a tool, edit it, then remove it", async ({ page }) => {
  const name = unique("E2E rake");
  await page.goto("/listings");
  await page.getByRole("button", { name: "List a tool" }).click();
  await page.getByLabel("Name").fill(name);
  await page.getByLabel("Category").selectOption("garden");
  await page.getByLabel("Short description").fill("Wooden handle. Created by the end-to-end suite.");
  await page.getByRole("button", { name: "List tool" }).click();
  await expect(page.getByRole("dialog")).toBeHidden(); // the dialog closes once it is listed

  await card(page, name, "Edit").getByRole("button", { name: "Edit" }).click();
  await page.getByLabel("Short description").fill("Edited by the end-to-end suite.");
  await expect(page.getByRole("dialog", { name })).toBeVisible();
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("dialog")).toBeHidden();
  await expect(page.getByText("Edited by the end-to-end suite.")).toBeVisible();

  page.once("dialog", (d) => d.accept());
  await card(page, name, "Remove").getByRole("button", { name: "Remove" }).click();
  await expect(page.getByRole("heading", { name })).toHaveCount(0);
});

test("the server's validation message shows under the field it is about", async ({ page }) => {
  await page.goto("/listings");
  await page.getByRole("button", { name: "List a tool" }).click();
  // Spaces pass the browser's `required` check, so only the server can reject this name.
  await page.getByLabel("Name").fill("   ");
  await page.getByLabel("Short description").fill("Rejected by the server.");
  await page.getByRole("button", { name: "List tool" }).click();
  const name = page.getByLabel("Name");
  await expect(name).toHaveAttribute("aria-invalid", "true");
  await expect(page.locator("#name-error")).toHaveText("Name is required");
  await name.fill("x");
  await expect(page.locator("#name-error")).toHaveCount(0); // editing clears it
});
