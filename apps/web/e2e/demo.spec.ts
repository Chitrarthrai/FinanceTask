import { expect, test } from "@playwright/test";

test("the demo link signs in and shows today's allowance", async ({ page }) => {
  await page.goto("/login?demo=1");
  await expect(page.getByTestId("hero-remaining")).toHaveText(/₹[\d,]+\.\d{2}/);
});

test("signed-out visitors are sent to login", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveURL(/\/login$/);
});

for (const width of [390, 1440]) {
  test(`screens fit ${width}px and every category is coloured in the light theme`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.emulateMedia({ colorScheme: "light" });
    await page.goto("/login?demo=1");
    await expect(page.getByTestId("hero-remaining")).toHaveText(/₹/);
    for (const s of ["", "/budget", "/costs", "/prefs", "/devices"]) {
      await page.goto(`/settings${s}`);
      await expect(page.locator("main h1")).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
    }
    await page.goto("/settings/security");
    await expect(page.getByRole("heading", { name: "Password" })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
    for (const path of ["/transactions", "/"]) {
      await page.goto(path);
      const beads = page.locator("main .bead");
      await expect(beads.first()).toBeVisible();
      expect(await beads.evaluateAll((els) => els.filter((e) => getComputedStyle(e).backgroundImage === "none").length)).toBe(0);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
    }
  });
}
