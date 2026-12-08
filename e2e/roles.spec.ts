import { expect, test, type Browser, type Page } from "@playwright/test";
import { ADMIN, USER } from "./users";

// Journeys that need more than one person: a lender and a borrower, and an admin acting on
// someone else's listing. Each role gets its own browser session. Every test creates its own
// tool with a unique name and removes it at the end, so the suite can run again and again.

const day = (offset: number) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);
const unique = (label: string) => `${label} ${Date.now().toString(36)}`;

// The card for a tool: the smallest block holding both its heading and the given text.
const card = (page: Page, name: string, text: string | RegExp) =>
  page
    .locator("div")
    .filter({ has: page.getByRole("heading", { name, exact: true }) })
    .filter({ hasText: text })
    .last();

// The checkbox reflects the server, so click it and wait for Convex to confirm the new state.
async function setChecked(box: ReturnType<Page["getByRole"]>, on: boolean) {
  if ((await box.isChecked()) !== on) await box.click();
  await expect(box).toBeChecked({ checked: on });
}

async function as(browser: Browser, state: string) {
  const context = await browser.newContext({ storageState: state });
  return context.newPage();
}

async function listTool(page: Page, name: string) {
  await page.goto("/listings");
  await page.getByRole("button", { name: "List a tool" }).click();
  await page.getByLabel("Name").fill(name);
  await page.getByLabel("Category").selectOption("hand tools");
  await page.getByLabel("Short description").fill("Created by the end-to-end suite.");
  await page.getByRole("button", { name: "List tool" }).click();
  await expect(page.getByRole("dialog")).toBeHidden();
  await expect(card(page, name, "Edit")).toBeVisible();
}

async function removeOwnTool(page: Page, name: string) {
  await page.goto("/listings");
  page.once("dialog", (d) => d.accept());
  await card(page, name, "Remove").getByRole("button", { name: "Remove" }).click();
  await expect(page.getByRole("heading", { name, exact: true })).toHaveCount(0);
}

async function requestToBorrow(page: Page, name: string, from: number, until: number) {
  await page.goto("/tools");
  await card(page, name, /Request to borrow/).getByRole("button", { name: /Request to borrow/ }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("From").fill(day(from));
  await dialog.getByLabel("Until").fill(day(until));
  await dialog.getByRole("button", { name: "Send request" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText("Request sent. The lender will be notified.")).toBeVisible();
}

test("lender approves a request, both see the loan with contact details, lender marks it returned", async ({ browser }) => {
  const lender = await as(browser, USER.state);
  const borrower = await as(browser, ADMIN.state); // any signed-in neighbour can borrow
  const tool = unique("E2E ladder");
  await listTool(lender, tool);

  await requestToBorrow(borrower, tool, 50, 52);

  await lender.goto("/incoming");
  const incoming = card(lender, tool, "Approve");
  await expect(incoming).toContainText(`requested by ${ADMIN.first}`);
  await expect(incoming).not.toContainText(ADMIN.email); // no contact details before approval
  await incoming.getByRole("button", { name: "Approve" }).click();
  await expect(lender.getByText(/Approved\. You can now see each other/)).toBeVisible();
  const loan = card(lender, tool, "Mark as returned");
  await expect(loan).toContainText("On loan");
  await expect(loan).toContainText(`Contact: ${ADMIN.email}`);

  await borrower.goto("/requests");
  const borrowed = card(borrower, tool, "On loan");
  await expect(borrowed).toContainText(`Contact: ${USER.email}`);

  await loan.getByRole("button", { name: "Mark as returned" }).click();
  await expect(card(lender, tool, /returned/i)).toBeVisible();
  await borrower.reload();
  await expect(card(borrower, tool, /returned/i)).toBeVisible();

  await removeOwnTool(lender, tool);
});

test("lender declines a request and the borrower sees it declined", async ({ browser }) => {
  const lender = await as(browser, USER.state);
  const borrower = await as(browser, ADMIN.state);
  const tool = unique("E2E sander");
  await listTool(lender, tool);

  await requestToBorrow(borrower, tool, 55, 56);
  await lender.goto("/incoming");
  await card(lender, tool, "Decline").getByRole("button", { name: "Decline" }).click();
  await expect(card(lender, tool, /declined/i)).toBeVisible();

  await borrower.goto("/requests");
  await expect(card(borrower, tool, /declined/i)).toBeVisible();
  await expect(card(borrower, tool, /declined/i)).not.toContainText("Contact:");

  await removeOwnTool(lender, tool);
});

test("a lender cannot borrow their own tool", async ({ browser }) => {
  const lender = await as(browser, USER.state);
  const tool = unique("E2E clamp");
  await listTool(lender, tool);
  await lender.goto("/tools");
  const own = card(lender, tool, "Your listing");
  await expect(own).toBeVisible();
  await expect(own.getByRole("button", { name: /Request to borrow/ })).toHaveCount(0);
  await removeOwnTool(lender, tool);
});

test("admin marks a Trusted Lender, and the badge shows on their tools", async ({ browser }) => {
  const user = await as(browser, USER.state);
  const admin = await as(browser, ADMIN.state);
  const tool = unique("E2E level");
  await listTool(user, tool);

  await admin.goto("/admin");
  const row = admin.locator("div").filter({ hasText: USER.email }).filter({ has: admin.getByRole("checkbox") }).last();
  const trusted = row.getByRole("checkbox", { name: "Trusted Lender" });
  await setChecked(trusted, false); // start from a known state
  await admin.goto("/tools");
  await expect(card(admin, tool, `Lent by ${USER.first}`)).not.toContainText("Trusted Lender");

  await admin.goto("/admin");
  await setChecked(trusted, true);
  await admin.goto("/tools");
  await expect(card(admin, tool, `Lent by ${USER.first}`)).toContainText("Trusted Lender");

  await admin.goto("/admin");
  await setChecked(trusted, false);
  await removeOwnTool(user, tool);
});

test("admin removes another neighbour's listing, sees every loan and the automation panel", async ({ browser }) => {
  const user = await as(browser, USER.state);
  const admin = await as(browser, ADMIN.state);
  const tool = unique("E2E grinder");
  await listTool(user, tool);

  await admin.goto("/admin");
  await expect(admin.getByRole("heading", { level: 1, name: "Admin" })).toBeVisible();
  for (const section of ["Automation failures", "Neighbours", "All listings", "All loans and requests"]) {
    await expect(admin.getByRole("heading", { level: 2, name: section })).toBeVisible();
  }
  // Seeded loans between other neighbours are visible to the admin only.
  await expect(admin.getByText(/from (Alice|Ben|Chloe)/).first()).toBeVisible();

  const listing = admin.locator("div").filter({ hasText: tool }).filter({ has: admin.getByRole("button", { name: "Remove" }) }).last();
  admin.once("dialog", (d) => d.accept());
  await listing.getByRole("button", { name: "Remove" }).click();
  await expect(admin.locator("div.line-through", { hasText: tool })).toBeVisible();

  await user.goto("/listings");
  await expect(user.getByRole("heading", { name: "My listings" })).toBeVisible();
  await expect(user.getByRole("heading", { name: tool, exact: true })).toHaveCount(0);
  await user.goto("/tools");
  await expect(user.getByRole("heading", { name: tool, exact: true })).toHaveCount(0);
});

test("a regular user has no Admin tab and is sent back from /admin with a message", async ({ browser }) => {
  const user = await as(browser, USER.state);
  await user.goto("/tools");
  await expect(user.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "All tools" })).toBeVisible();
  await expect(user.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Admin" })).toHaveCount(0);
  await user.goto("/admin");
  await expect(user).toHaveURL(/\/tools$/);
  await expect(user.getByText("You're not authorised to view the Admin page.")).toBeVisible();
  await expect(user.getByRole("heading", { name: "All listings" })).toHaveCount(0);
});
