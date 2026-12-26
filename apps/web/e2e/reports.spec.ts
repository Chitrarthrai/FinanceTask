import type { Page } from "@playwright/test";
import { expect, test } from "./test";

/** Reads the live demo; every write stops in the browser. */
test.beforeEach(async ({ context, page }) => {
  await context.route(/\/(rest|storage)\/v1\//, (r) => (["GET", "HEAD", "OPTIONS"].includes(r.request().method()) ? r.fallback() : r.abort()));
  await page.goto("/login?demo=1");
  await expect(page.getByTestId("hero-remaining")).toHaveText(/₹/, { timeout: 20_000 });
});
const over = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);

for (const width of [320, 390, 768, 1024, 1440]) {
  test(`Analytics and Reports fit ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    const pages = [["analytics", "/analytics", "By category"], ["analytics-past", "/analytics?month=PAST", "By category"], ["report", "/reports", "Pocket money by category"], ["report-year", "/reports?view=yearly", "Categories over the year"]];
    const past = new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth() - 1, 15)).toISOString().slice(0, 7);
    for (const [name, url, heading] of pages) {
      await page.goto(url.replace("PAST", past));
      await expect(page.getByRole("heading", { name: heading }).first()).toBeVisible({ timeout: 15_000 });
      expect(await over(page), name).toBeLessThanOrEqual(0);
      if (width < 1024) await expect(page.getByRole("navigation", { name: "Money" }).locator("[aria-current]")).toBeInViewport({ ratio: 0.99 });
      if (process.env.SHOTS) for (const colorScheme of ["dark", "light"] as const) { await page.emulateMedia({ colorScheme }); await page.screenshot({ path: `${process.env.SHOTS}/${name}-${width}-${colorScheme}.png`, fullPage: true }); }
    }
  });
}

test("a report prints on one page, alone, and the day under the chart follows the arrows", async ({ page }) => {
  await page.goto("/reports");
  await expect(page.getByRole("region", { name: "PDF preview" })).toBeVisible({ timeout: 15_000 });
  await page.emulateMedia({ media: "print" });
  await expect(page.getByRole("navigation", { name: "Main" }).first()).toBeHidden();
  const pdf = await page.pdf({ preferCSSPageSize: true, printBackground: true, path: process.env.SHOTS && `${process.env.SHOTS}/report.pdf` });
  expect(pdf.toString("latin1").match(/\/Type\s*\/Page\b/g)).toHaveLength(1);
  await page.emulateMedia({ media: "screen", colorScheme: "dark" });
  await page.goto("/reports?view=yearly");
  await expect(page.getByRole("region", { name: "PDF preview" })).toBeVisible({ timeout: 15_000 });
  await page.emulateMedia({ media: "print", colorScheme: "dark" });
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).colorScheme)).toBe("light"); // or the margins are black
  const year = await page.pdf({ preferCSSPageSize: true, printBackground: true, path: process.env.SHOTS && `${process.env.SHOTS}/year.pdf` });
  expect(year.toString("latin1").match(/\/Type\s*\/Page\b/g)).toHaveLength(1);
  if (process.env.SHOTS) { await page.setViewportSize({ width: 680, height: 1000 }); await page.screenshot({ path: `${process.env.SHOTS}/paper.png`, fullPage: true }); }
  await page.emulateMedia({ media: "screen" });
  await page.goto("/analytics");
  const chart = page.getByRole("slider");
  await chart.focus();
  await page.keyboard.press("Home");
  await expect(chart).toHaveAttribute("aria-valuenow", "1");
  await expect(page.getByText(/^1 \w+ · spent/)).toBeVisible();
});
