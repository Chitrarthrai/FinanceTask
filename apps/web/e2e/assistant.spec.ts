import { expect, test } from "./test";

test.skip(process.env.VITE_AI !== "1", "The assistant is only built in with VITE_AI=1");

// The AI itself is played by the test; everything around it is real. Nothing is written to the demo account.
for (const [width, height] of [[390, 844], [1440, 900]] as const) test(`the assistant proposes, and only Confirm saves, at ${width}`, async ({ page }) => {
  await page.setViewportSize({ width, height });
  const saved: Record<string, unknown>[] = [];
  await page.route(/\/rest\/v1\//, async (r) => {
    const req = r.request();
    if (["GET", "HEAD", "OPTIONS"].includes(req.method())) return r.fallback();
    if (req.method() === "POST" && req.url().includes("/transactions")) {
      const row = { local_date: String(req.postDataJSON().occurred_at).slice(0, 10), review_status: "approved", deleted_at: null, ...req.postDataJSON() };
      saved.push(row);
      return r.fulfill({ status: 201, json: row });
    }
    return r.fulfill({ status: 500, json: { message: "blocked by the test" } });
  });
  let asked: { facts: string; messages: { text: string }[] } | undefined;
  await page.route(/\/functions\/v1\/ai/, (r) => {
    const headers = { "access-control-allow-origin": "*", "access-control-allow-headers": "*" };
    if (r.request().method() === "OPTIONS") return r.fulfill({ status: 200, headers });
    asked = r.request().postDataJSON();
    return r.fulfill({ status: 200, headers, json: { text: "Here it is. Confirm and I'll add it.", proposals: [{ kind: "expense", title: "Zomato lunch", amount: "250", category: "Food" }], used: 2, allowed: 5 } });
  });
  await page.goto("/login?demo=1");
  await expect(page.getByTestId("hero-remaining")).toBeVisible({ timeout: 20_000 });
  await page.getByRole("button", { name: "Assistant" }).first().click();
  const panel = page.getByRole("dialog", { name: "Assistant" });
  await expect(panel.getByRole("button", { name: "How much can I spend this weekend?" })).toBeEnabled();
  await panel.getByLabel("Your question").fill("Add 250 for Zomato lunch today");
  await panel.getByRole("button", { name: "Send" }).click();
  await expect(panel.getByRole("button", { name: "Confirm" })).toBeVisible();
  expect(asked!.facts).toContain("Left to spend today");
  expect(saved).toHaveLength(0);
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/assistant-${width}.png` });
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  await panel.getByRole("button", { name: "Confirm" }).click();
  await expect(panel.getByRole("button", { name: "Undo" })).toBeVisible();
  expect(saved).toHaveLength(1);
  expect(saved[0]).toMatchObject({ amount: 250, title: "Zomato lunch", source: "ai" });
});
