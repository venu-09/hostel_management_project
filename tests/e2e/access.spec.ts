import { expect, test } from "@playwright/test";
import { ACCOUNTS, signIn } from "./helpers";

test.describe("authentication and role access", () => {
  test("signed-out visitors are sent to login and returned afterwards", async ({ page }) => {
    await page.goto("/billing");
    await expect(page).toHaveURL(/\/login\?next=%2Fbilling/);
    await page.getByLabel("Email").fill(ACCOUNTS.accountant);
    await page.getByLabel("Password").fill("demo1234");
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page).toHaveURL(/\/billing$/);
    await expect(page.getByRole("heading", { name: "Billing & payments" })).toBeVisible();
  });

  test("wrong password shows a readable error and keeps the email", async ({ page }) => {
    await page.goto("/login");
    await page.getByLabel("Email").fill(ACCOUNTS.owner);
    await page.getByLabel("Password").fill("not-the-password");
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page.locator("form [role=alert]")).toContainText(/incorrect|invalid/i);
    await expect(page.getByLabel("Email")).toHaveValue(ACCOUNTS.owner);
  });

  test("an open redirect in ?next is ignored", async ({ page }) => {
    await signIn(page, "owner", "https://evil.example.com");
    await expect(page).toHaveURL(/\/dashboard$/);
  });

  test("maintenance staff only see their assigned work", async ({ page }) => {
    await signIn(page, "maintenance");
    await expect(page).toHaveURL(/\/tickets$/);
    const nav = page.getByRole("navigation", { name: "Main" });
    await expect(nav.getByRole("link", { name: "Maintenance" })).toBeVisible();
    await expect(nav.getByRole("link", { name: "Residents" })).toHaveCount(0);
    await expect(nav.getByRole("link", { name: "Billing & payments" })).toHaveCount(0);
    // Direct navigation to a finance page is refused.
    await page.goto("/billing");
    await expect(page).toHaveURL(/\/tickets$/);
  });

  test("residents cannot open the staff console", async ({ page }) => {
    await signIn(page, "resident");
    await expect(page).toHaveURL(/\/portal$/);
    await page.goto("/residents");
    await expect(page).toHaveURL(/\/portal$/);
  });

  test("CSV exports require a session and the right role", async ({ page, request }) => {
    const anonymous = await request.get("/api/export/dues");
    expect(anonymous.status()).toBe(401);
    await signIn(page, "manager");
    const forbidden = await page.request.get("/api/export/dues");
    expect(forbidden.status()).toBe(403);
    const allowed = await page.request.get("/api/export/residents");
    expect(allowed.status()).toBe(200);
    expect(allowed.headers()["content-type"]).toContain("text/csv");
  });
});
