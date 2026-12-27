import { expect, test } from "./test";

const theme = async (page: import("@playwright/test").Page, name: string) => { await page.locator("label").filter({ hasText: new RegExp(`^${name}$`) }).click(); };
const moving = (page: import("@playwright/test").Page) => page.evaluate(() => document.getAnimations().length);

test("a new theme opens as a circle, and nothing moves when motion is off", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/login?demo=1");
  await expect(page.getByTestId("hero-remaining")).toBeVisible({ timeout: 20_000 });
  await page.goto("/settings/prefs");
  await theme(page, "Dark");
  if (process.env.SHOTS) { await page.waitForTimeout(120); await page.screenshot({ path: `${process.env.SHOTS}/reveal.png` }); }
  await expect(page.locator("html")).toHaveClass(/dark/);
  await theme(page, "Light");
  await expect(page.locator("html")).not.toHaveClass(/dark/);
  await theme(page, "Still");
  await theme(page, "Dark");
  await expect(page.locator("html")).toHaveClass(/dark/);
  // What was already fading when motion went off may finish.
  await expect.poll(() => moving(page), { timeout: 1500 }).toBe(0);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await theme(page, "Full");
  await page.goto("/");
  await expect(page.getByTestId("hero-remaining")).toBeVisible({ timeout: 20_000 });
  expect(await moving(page)).toBe(0);
});
