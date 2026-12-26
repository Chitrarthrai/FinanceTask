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

for (const width of [320, 390, 768, 1024, 1440]) {
  test(`Review fits ${width}px and reads a pasted SMS`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/review");
    const box = page.getByLabel("Paste a bank SMS");
    await expect(box).toBeVisible();
    const shot = async (name: string) => { if (process.env.SHOTS) for (const colorScheme of ["dark", "light"] as const) { await page.emulateMedia({ colorScheme }); await page.screenshot({ path: `${process.env.SHOTS}/${name}-${width}-${colorScheme}.png`, fullPage: true }); } };
    await shot("review");
    await box.fill("ICICI Bank Acct XX902 debited for Rs 60.00 on 21-Dec-26; paytmqr2810050501011ox@paytm credited. UPI:635522119043.");
    await page.getByRole("button", { name: "Read it" }).click();
    const card = page.getByRole("region", { name: "Pasted bank SMS" });
    await expect(card.getByLabel("Amount")).toHaveValue("60.00");
    expect(await over(page)).toBeLessThanOrEqual(0);
    await shot("review-pasted");
    await card.getByLabel("Shop or person").fill("Chai stall");
    await card.getByRole("button", { name: "Approve" }).click();
    await expect(card.getByText(/Not added\. Check your connection/)).toBeVisible();
  });
}

for (const width of [320, 390, 768, 1024, 1440]) {
  test(`Repeats fits ${width}px, and changes, pauses and stops`, async ({ page, context }) => {
    // The demo's own repeats, changed only in this browser.
    let rows: Record<string, unknown>[] | null = null;
    await context.route(/rest\/v1\/recurring_rules/, async (r) => {
      const q = r.request(), url = new URL(q.url());
      try {
        rows ??= (await (await r.fetch({ method: "GET", url: `${url.origin}${url.pathname}?select=*`, postData: undefined })).json()) as Record<string, unknown>[];
        if (q.method() === "GET") return await r.fulfill({ json: rows.filter((x) => !x.end_date), headers: { "access-control-allow-origin": "*" } });
        if (q.method() !== "PATCH") return await r.fallback();
        const row = rows.find((x) => `eq.${String(x.id)}` === url.searchParams.get("id"))!;
        Object.assign(row, q.postDataJSON());
        await r.fulfill({ json: [row], headers: { "access-control-allow-origin": "*" } });
      } catch { /* the page moved on */ }
    });
    await page.setViewportSize({ width, height: 900 });
    const shot = async (name: string) => { if (process.env.SHOTS) for (const colorScheme of ["dark", "light"] as const) { await page.emulateMedia({ colorScheme }); await page.screenshot({ path: `${process.env.SHOTS}/${name}-${width}-${colorScheme}.png`, fullPage: true }); } };
    await page.goto("/");
    await expect(page.getByRole("heading", { name: "Bills coming up" })).toBeVisible();
    await expect(page.getByText("Loading your bills")).toHaveCount(0);
    expect(await over(page)).toBeLessThanOrEqual(0);
    await shot("home");
    await page.goto("/transactions");
    await page.getByRole("link", { name: /^Repeats/ }).click();
    const list = page.getByRole("region", { name: "Repeats" });
    const change = list.getByRole("button", { name: /^Change / }).first();
    const name = (await change.getAttribute("aria-label"))!.slice(7);
    expect(await over(page)).toBeLessThanOrEqual(0);
    await shot("repeats");
    await change.click();
    await page.getByLabel("Amount", { exact: true }).fill("123.45");
    await expect(page.getByText(/● Changed · was/)).toBeVisible();
    expect(await over(page)).toBeLessThanOrEqual(0);
    await shot("repeats-change");
    await page.getByRole("button", { name: "Save change" }).click();
    await expect(list.getByText("123.45").first()).toBeVisible();
    await page.getByRole("button", { name: /Undo/ }).click();
    await expect(list.getByText("123.45")).toHaveCount(0);
    await list.getByRole("button", { name: `Pause ${name}` }).click();
    await expect(list.getByRole("button", { name: `Resume ${name}` })).toBeVisible();
    await list.getByRole("button", { name: `Resume ${name}` }).click();
    await list.getByRole("button", { name: `Stop ${name}` }).click();
    await shot("repeats-stop");
    await page.getByRole("button", { name: "Stop repeating" }).click();
    await expect(page.getByRole("button", { name: `Stop ${name}` })).toHaveCount(0);
    await page.getByRole("button", { name: /Undo/ }).click();
    await expect(page.getByRole("button", { name: `Stop ${name}` })).toBeVisible();
  });
}
