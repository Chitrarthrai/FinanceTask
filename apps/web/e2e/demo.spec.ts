import { expect, test } from "@playwright/test";

test("the demo link signs in and shows today's allowance", async ({ page }) => {
  await page.goto("/login?demo=1");
  await expect(page.getByTestId("hero-remaining")).toHaveText(/₹[\d,]+\.\d{2}/);
});

test("signed-out visitors are sent to login", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveURL(/\/login$/);
});
