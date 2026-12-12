import { expect, test } from "@playwright/test";
import { expectNoHorizontalOverflow, signIn } from "./helpers";

test("resident raises a complaint and sees it in their list", async ({ page }) => {
  await signIn(page, "resident");
  await page.goto("/portal/complaints");
  await page.getByRole("button", { name: "Raise a complaint" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Category").selectOption("Plumbing");
  await dialog.getByLabel("Title").fill("Shower is cold");
  await dialog.getByLabel("Details").fill("No hot water since this morning.");
  await dialog.getByRole("button", { name: "Submit" }).click();
  await expect(page.getByText("Shower is cold")).toBeVisible();
});

test("the resident sees only their own invoices", async ({ page }) => {
  await signIn(page, "owner");
  await page.goto("/billing");
  const foreignInvoice = await page.getByRole("link", { name: /^INV-/ }).first().getAttribute("href");
  await page.getByRole("button", { name: "Sign out" }).click();

  await signIn(page, "resident");
  // Another resident's invoice renders the not-found page, revealing nothing.
  // (With streaming the status may already be 200, so assert on content.)
  await page.goto(foreignInvoice!);
  const ownInvoice = page.getByRole("heading", { name: "Invoice", exact: true });
  if (await ownInvoice.isVisible()) {
    await expect(page.getByText("Ananya Gupta")).toBeVisible(); // only if it is genuinely hers
  } else {
    await expect(page.getByRole("heading", { name: "Not found" })).toBeVisible();
  }
});

test.describe("mobile layout", () => {
  test.use({ viewport: { width: 375, height: 812 } });

  for (const path of ["/dashboard", "/residents", "/billing", "/properties", "/reports", "/tickets"]) {
    test(`${path} does not scroll sideways at 375px`, async ({ page }) => {
      await signIn(page, "owner", path);
      await expect(page.locator("main h1")).toBeVisible();
      await expectNoHorizontalOverflow(page);
    });
  }

  test("the resident portal fits a phone", async ({ page }) => {
    await signIn(page, "resident");
    await expect(page.getByRole("heading", { name: /^Hi,/ })).toBeVisible();
    await expectNoHorizontalOverflow(page);
  });
});
