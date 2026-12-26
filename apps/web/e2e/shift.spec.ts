import { expect, test } from "./test";

// The first load, with a slow answer and nothing kept in the browser: that is when things used to jump.
for (const [width, height] of [[390, 844], [768, 1024], [1440, 900]] as const) test(`nothing jumps while a page loads at ${width}`, async ({ page }) => {
  test.setTimeout(90_000);
  await page.route(/\/(rest|storage)\/v1\//, async (r) => {
    if (!["GET", "HEAD", "OPTIONS"].includes(r.request().method())) return r.fulfill({ status: 500, json: { message: "blocked by the test" } });
    await new Promise((done) => setTimeout(done, 250));
    return r.fallback();
  });
  await page.setViewportSize({ width, height });
  await page.goto("/login?demo=1");
  await expect(page.getByTestId("hero-remaining")).toBeVisible({ timeout: 20_000 });
  await page.addInitScript(() => {
    localStorage.removeItem("financetask.lastCopy");
    const w = window as unknown as { moved: number };
    w.moved = 0;
    new PerformanceObserver((l) => { for (const e of l.getEntries() as unknown as { value: number }[]) w.moved += e.value; }).observe({ type: "layout-shift", buffered: true });
  });
  const moved: Record<string, number> = {};
  for (const path of ["/", "/transactions", "/categories", "/analytics", "/reports", "/tasks", "/notes", "/settings"]) {
    await page.goto(path);
    await page.waitForLoadState("networkidle");
    await expect(page.getByRole("status").filter({ hasText: /^Loading/ })).toHaveCount(0);
    moved[path] = await page.evaluate(() => (window as unknown as { moved: number }).moved);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), `${path} is wider than the screen`).toBeLessThanOrEqual(0);
  }
  // 0.1 is the limit of what counts as steady.
  expect(Object.entries(moved).filter(([, v]) => v > 0.1), JSON.stringify(moved)).toEqual([]);
});
