import { expect, test } from "./test";

test.beforeEach(async ({ page }) => {
  await page.route(/\/(rest|storage)\/v1\//, (r) => (["GET", "HEAD", "OPTIONS"].includes(r.request().method()) ? r.fallback() : r.fulfill({ status: 500, json: { message: "blocked by the test" } })));
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/login?demo=1");
  await expect(page.getByTestId("hero-remaining")).toBeVisible({ timeout: 20_000 });
});

test("Back from a past day shows today, not the page before", async ({ page }) => {
  await page.goto("/transactions");
  await page.getByRole("link", { name: "Home", exact: true }).first().click();
  const back = page.getByRole("button", { name: /Back to today/ });
  test.skip(new Date().getDate() < 4, "needs earlier days in this month");
  await page.getByRole("slider").focus();
  for (let i = 0; i < 3; i++) await page.keyboard.press("ArrowLeft");
  await expect(back).toBeVisible();
  await page.goBack();
  await expect(page.getByTestId("hero-remaining")).toBeVisible();
  await expect(back).toHaveCount(0);
  await page.goBack();
  await expect(page).toHaveURL(/transactions/);
});

test("all matches of every month open from the command bar", async ({ page }) => {
  await page.keyboard.press("Control+k");
  await page.keyboard.type("zomato");
  await page.getByRole("option", { name: /Show all/ }).click();
  await expect(page.getByText(/matches in all months/)).toBeVisible();
  await expect(page).toHaveTitle("Transactions · FinanceTask");
});

test("turning a tablet keeps the add line", async ({ page }) => {
  await page.goto("/transactions");
  const title = page.getByLabel("What was it?");
  for (const width of [768, 1024, 768]) {
    await page.setViewportSize({ width, height: 1000 });
    if (width === 768 && !(await title.inputValue())) { await page.getByLabel("Amount", { exact: true }).fill("123"); await title.fill("Tea"); }
    await expect(title).toHaveValue("Tea");
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/turn-${width}.png` });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/turn-1440.png` });
});
