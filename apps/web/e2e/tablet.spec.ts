import { expect, test } from "./test";

test("a tablet has the tab bar, the search field and the add line", async ({ page }) => {
  await page.route(/\/(rest|storage)\/v1\//, (r) => (["GET", "OPTIONS"].includes(r.request().method()) ? r.fallback() : r.fulfill({ status: 500, json: { message: "blocked by the test" } })));
  await page.setViewportSize({ width: 768, height: 1024 });
  await page.goto("/login?demo=1");
  await expect(page.getByTestId("hero-remaining")).toBeVisible({ timeout: 20_000 });
  const shot = async (name: string) => {
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), name).toBeLessThanOrEqual(0);
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/tab-${name}.png` });
  };
  await expect(page.getByText("Recent")).toBeVisible();
  await shot("home");
  await page.getByRole("combobox").fill("spent 250 on zomato");
  await expect(page.getByText("Draft · not saved yet")).toBeVisible();
  await shot("command");
  await page.keyboard.press("Escape");
  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Money" }).click();
  await expect(page.getByText(/^Showing all/)).toBeVisible();
  await page.getByRole("button", { name: "Add transaction" }).click();
  await expect(page.getByRole("textbox", { name: "Amount" })).toBeFocused();
  await shot("money");
  for (const width of [834, 1023]) { await page.setViewportSize({ width, height: 1100 }); await shot(`money-${width}`); }
  for (const [name, path] of [["tasks", "/tasks?view=board"], ["categories", "/categories"], ["settings", "/settings/prefs"], ["notes", "/notes"]]) { await page.goto(path); await expect(page.getByRole("heading", { level: 1 })).toBeVisible(); await page.waitForLoadState("networkidle"); await shot(name); }
});
