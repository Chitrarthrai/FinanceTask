import { expect, test } from "@playwright/test";

/** Reads the live demo; every write stops in the browser. */
test.beforeEach(async ({ context, page }) => {
  await context.route(/\/(rest|storage)\/v1\//, (r) => (["GET", "HEAD", "OPTIONS"].includes(r.request().method()) ? r.fallback() : r.abort()));
  await page.goto("/login?demo=1");
  await expect(page.getByTestId("hero-remaining")).toHaveText(/₹/, { timeout: 20_000 });
});
const over = (page: import("@playwright/test").Page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);

for (const width of [320, 390, 768, 1024, 1440]) {
  test(`Categories fits ${width}px, with its form and delete question`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/categories");
    const food = page.getByRole("region", { name: "Pocket" }).getByRole("button", { name: "Edit Food" });
    await expect(food).toBeVisible();
    expect(await over(page)).toBeLessThanOrEqual(0);
    const shot = async (name: string) => { if (process.env.SHOTS) for (const colorScheme of ["dark", "light"] as const) { await page.emulateMedia({ colorScheme }); await page.screenshot({ path: `${process.env.SHOTS}/${name}-${width}-${colorScheme}.png`, fullPage: !name.includes("-") }); } };
    await shot("cats");
    await food.click();
    await page.getByText("Variable", { exact: true }).last().click();
    await expect(page.getByText(/Food moves from Pocket to Variable/)).toBeVisible();
    expect(await over(page)).toBeLessThanOrEqual(0);
    await shot("cats-form");
    await page.getByRole("button", { name: "Delete" }).click();
    await expect(page.getByText(/Where should they go/)).toBeVisible();
    await shot("cats-delete");
  });
}

test("a category that couldn't be saved keeps what was typed", async ({ page }) => {
  await page.goto("/categories");
  await page.getByRole("button", { name: "+ New category" }).click();
  await page.getByLabel("Name").fill("Pets");
  await page.getByRole("button", { name: "Add category" }).click();
  await expect(page.getByText(/Not saved\. Check your connection/)).toBeVisible();
  await expect(page.getByLabel("Name")).toHaveValue("Pets");
});
