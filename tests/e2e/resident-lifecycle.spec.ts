import { expect, test } from "@playwright/test";
import { signIn } from "./helpers";

test("manager registers a resident, checks them in and records a payment", async ({ page }) => {
  const phone = `9${Date.now().toString().slice(-9)}`;
  await signIn(page, "manager");

  // Register
  await page.goto("/residents/new");
  await page.getByLabel("Full name").fill("Playwright Tester");
  await page.getByLabel("Mobile number").fill(phone);
  await page.getByLabel("Property").selectOption({ label: "Green Leaf Koramangala" });
  await page.getByRole("button", { name: "Register resident" }).click();
  await expect(page).toHaveURL(/\/residents\/[^/]+\?created=1|\/residents\/[^/]+$/);
  await expect(page.getByRole("heading", { name: /Playwright Tester/ })).toBeVisible();

  // Duplicate phone is rejected with a clear message
  await page.goto("/residents/new");
  await page.getByLabel("Full name").fill("Someone Else");
  await page.getByLabel("Mobile number").fill(phone);
  await page.getByLabel("Property").selectOption({ label: "Green Leaf Koramangala" });
  await page.getByRole("button", { name: "Register resident" }).click();
  await expect(page.getByText(/already/i).first()).toBeVisible();
  await page.goBack();
  await page.goBack();

  // Allocate a bed and check in
  await page.goto(`/residents?q=${phone}`);
  await page.getByRole("link", { name: "Playwright Tester" }).click();
  await page.getByRole("button", { name: "Allocate bed" }).click();
  const dialog = page.getByRole("dialog");
  // Beds of the resident's own property are listed first.
  await expect(dialog.locator("select[name=bedId] option").nth(1)).toContainText("Green Leaf Koramangala");
  await dialog.locator("select[name=bedId]").selectOption({ index: 1 });
  await dialog.getByRole("button", { name: "Check in" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText("Checked in", { exact: true })).toBeVisible();

  // Record a UPI payment: reference is required
  await page.getByRole("button", { name: "Record payment" }).click();
  const payment = page.getByRole("dialog");
  await payment.getByLabel("Amount").fill("1500");
  await payment.getByRole("button", { name: "Save payment" }).click();
  await expect(payment.getByText(/reference/i).first()).toBeVisible();
  await payment.getByLabel("Reference (UTR / txn ID)").fill("UTR-E2E-1");
  await payment.getByRole("button", { name: "Save payment" }).click();
  await expect(payment).toBeHidden();

  // The receipt is listed on the ledger and opens as a printable document
  const receipt = page.getByRole("link", { name: /^RCP-/ }).last();
  await expect(receipt).toBeVisible();
  await receipt.click();
  await expect(page.getByRole("heading", { name: "Payment receipt" })).toBeVisible();
  await expect(page.getByText("₹1,500").first()).toBeVisible();
});

test("generating a rent cycle twice never duplicates invoices", async ({ page }) => {
  await signIn(page, "accountant");
  await page.goto("/billing");
  const generate = async () => {
    await page.getByRole("button", { name: "Generate rent cycle" }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("Property").selectOption({ label: "Green Leaf HSR Layout" });
    await dialog.getByRole("button", { name: "Generate invoices" }).click();
    await expect(dialog).toBeHidden();
  };
  await generate(); // may bill residents who arrived since the seed
  const invoiceCount = await page.getByRole("link", { name: /^INV-/ }).count();
  await generate();
  await expect(page.getByText(/nothing new to bill/i).first()).toBeVisible();
  await expect(page.getByRole("link", { name: /^INV-/ })).toHaveCount(invoiceCount);
});
