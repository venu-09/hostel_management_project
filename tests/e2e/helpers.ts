import { expect, type Page } from "@playwright/test";

export const PASSWORD = "demo1234";
export const ACCOUNTS = {
  owner: "owner@demo.hostelhub.app",
  manager: "manager@demo.hostelhub.app",
  accountant: "accounts@demo.hostelhub.app",
  maintenance: "maintenance@demo.hostelhub.app",
  resident: "resident@demo.hostelhub.app",
} as const;

export async function signIn(page: Page, who: keyof typeof ACCOUNTS, next?: string) {
  await page.goto(next ? `/login?next=${encodeURIComponent(next)}` : "/login");
  await page.getByLabel("Email").fill(ACCOUNTS[who]);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).not.toHaveURL(/\/login/);
}

/** A page must not scroll sideways; wide tables scroll inside their own container. */
export async function expectNoHorizontalOverflow(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow, "page scrolls horizontally").toBeLessThanOrEqual(1);
}
