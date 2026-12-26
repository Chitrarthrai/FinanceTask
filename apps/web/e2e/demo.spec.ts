import { expect, test } from "@playwright/test";

test("the demo link signs in and shows today's allowance", async ({ page }) => {
  await page.goto("/login?demo=1");
  await expect(page.getByTestId("hero-remaining")).toHaveText(/₹[\d,]+\.\d{2}/, { timeout: 20_000 });
});

test("signed-out visitors see the start page, and are asked to sign in for the rest", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Know exactly what you can spend today.");
  await page.goto("/transactions");
  await expect(page).toHaveURL(/\/login$/);
});

for (const width of [390, 1440]) {
  test(`screens fit ${width}px and every category is coloured in the light theme`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.emulateMedia({ colorScheme: "light" });
    await page.goto("/login?demo=1");
    await expect(page.getByTestId("hero-remaining")).toHaveText(/₹/, { timeout: 20_000 });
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

test("without internet the app still opens, and offers what it loaded last", async ({ page, context }) => {
  test.setTimeout(60_000);
  await page.goto("/login?demo=1");
  const left = page.getByTestId("hero-remaining");
  await expect(left).toHaveText(/₹[\d,]+\.\d{2}/);
  await page.evaluate(() => navigator.serviceWorker.ready);
  await expect.poll(() => page.evaluate(() => Object.values(localStorage).some((v) => v.includes('"transactions"')))).toBe(true);
  await page.waitForTimeout(1000); // the number rolls in
  const before = await left.innerText();
  await context.setOffline(true);
  await page.goto("/");
  await page.getByRole("button", { name: /^Show what loaded at / }).click({ timeout: 40_000 });
  await expect(page.getByText(/^Couldn't refresh\. This is what loaded at /)).toBeVisible();
  await expect.poll(() => left.innerText()).toBe(before);
  await context.setOffline(false);
});

test("without internet an old sign-in still shows the copy, and a real sign-out doesn't", async ({ page, context }) => {
  test.setTimeout(60_000);
  await page.goto("/login?demo=1");
  await expect(page.getByTestId("hero-remaining")).toHaveText(/₹/);
  await page.evaluate(() => navigator.serviceWorker.ready);
  await expect.poll(() => page.evaluate(() => Object.values(localStorage).some((v) => v.includes('"transactions"')))).toBe(true);
  await context.setOffline(true);
  // As if the page was last open some hours ago.
  await page.evaluate(() => {
    const key = Object.keys(localStorage).find((k) => k.endsWith("-auth-token"))!;
    localStorage.setItem(key, JSON.stringify({ ...JSON.parse(localStorage.getItem(key)!), expires_at: Math.floor(Date.now() / 1000) - 7200 }));
  });
  await page.goto("/");
  await page.getByRole("button", { name: /^Show what loaded at / }).click({ timeout: 5_000 });
  await expect(page.getByTestId("hero-remaining")).toHaveText(/₹/);
  await context.setOffline(false);
  await expect(page.getByText(/^Couldn't refresh/)).toHaveCount(0, { timeout: 45_000 });
  await page.goto("/settings/devices");
  await page.getByRole("button", { name: "Sign out", exact: true }).click();
  await expect(page).toHaveURL(/\/login$/);
  expect(await page.evaluate(() => localStorage.getItem("financetask.lastCopy"))).toBeNull();
});

test("the demo leads to a new account, and doesn't sign anyone else out", async ({ page, browser }) => {
  const other = await (await browser.newContext()).newPage();
  for (const p of [page, other]) { await p.goto("/login?demo=1"); await expect(p.getByTestId("hero-remaining")).toHaveText(/₹/); }
  for (const width of [390, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/transactions");
    await page.getByRole("button", { name: "Export CSV" }).click();
    const card = (await page.getByRole("dialog", { name: "Export is off in the demo" }).boundingBox())!;
    expect(card.x).toBeGreaterThanOrEqual(0);
    expect(card.x + card.width).toBeLessThanOrEqual(width);
    await page.getByRole("button", { name: "Keep exploring" }).click();
  }
  await page.getByRole("button", { name: "Create free account" }).click();
  await expect(page).toHaveURL(/\/login\?signup=1$/);
  await expect(page.getByRole("radio", { name: "Create account" })).toBeChecked();
  await other.reload();
  await expect(other.getByTestId("hero-remaining")).toHaveText(/₹/);
  await other.context().close();
});

for (const expired of [false, true]) {
  test(`Settings opened offline ${expired ? "with an old sign-in " : ""}says so at once, and loads by itself with the edits kept`, async ({ page, context }) => {
    test.setTimeout(90_000);
    await page.goto("/login?demo=1");
    await expect(page.getByTestId("hero-remaining")).toHaveText(/₹/);
    await page.evaluate(() => navigator.serviceWorker.ready);
    await expect.poll(() => page.evaluate(() => Object.values(localStorage).some((v) => v.includes('"transactions"')))).toBe(true);
    await context.setOffline(true);
    if (expired) await page.evaluate(() => {
      const key = Object.keys(localStorage).find((k) => k.endsWith("-auth-token"))!;
      localStorage.setItem(key, JSON.stringify({ ...JSON.parse(localStorage.getItem(key)!), expires_at: 1000 }));
    });
    await page.goto("/settings/budget");
    await page.getByRole("button", { name: /^Show what loaded at / }).click({ timeout: 5_000 });
    await page.getByLabel("Salary, after tax").fill("123456"); // never saved
    if (expired) await page.waitForTimeout(28_000); // until the renewal gives up, which supabase-js then remembers
    await context.setOffline(false);
    await expect(page.getByText(/^Couldn't refresh/)).toHaveCount(0, { timeout: 10_000 });
    await expect(page.getByLabel("Salary, after tax")).toHaveValue("123456");
  });
}

test("the card about export stays inside the page at every width", async ({ page }) => {
  await page.goto("/login?demo=1");
  await expect(page.getByTestId("hero-remaining")).toHaveText(/₹/, { timeout: 20_000 });
  for (const width of [320, 360, 390, 768, 1024, 1100, 1180, 1280, 1440]) {
    await page.setViewportSize({ width, height: 800 });
    await page.goto("/transactions");
    await page.getByRole("button", { name: "Export CSV" }).click();
    const card = (await page.getByRole("dialog", { name: "Export is off in the demo" }).boundingBox())!;
    expect(card.x, `${width}`).toBeGreaterThanOrEqual(width >= 1024 ? 90 : 0); // clear of the side menu
    expect(card.x + card.width, `${width}`).toBeLessThanOrEqual(width);
  }
});

for (const answer of ["slow", "500", "dropped"] as const) {
  test(`Create free account opens the new account form when the sign-out is ${answer}`, async ({ page }) => {
    await page.goto("/login?demo=1");
    await expect(page.getByTestId("hero-remaining")).toHaveText(/₹/, { timeout: 20_000 });
    await page.route(/auth\/v1\/logout/, async (r) => {
      if (answer === "dropped") return r.abort();
      if (answer === "500") return r.fulfill({ status: 500, body: "{}" });
      await new Promise((done) => setTimeout(done, 3000));
      return r.continue().catch(() => {});
    });
    await page.goto("/transactions");
    await page.getByRole("button", { name: "Create free account" }).click();
    await expect(page).toHaveURL(/\/login\?signup=1$/, { timeout: 2000 });
    await expect(page.getByRole("radio", { name: "Create account" })).toBeChecked();
  });
}

test("a very long name doesn't push the demo banner off the page", async ({ page }) => {
  await page.route(/rest\/v1\/profiles/, async (r) => {
    try {
      const response = await r.fetch();
      const body = await response.json();
      const long = (p: object) => ({ ...p, full_name: "W".repeat(80) });
      await r.fulfill({ response, json: Array.isArray(body) ? body.map(long) : long(body) });
    } catch { /* the page moved on before this answer came */ }
  });
  await page.goto("/login?demo=1");
  await expect(page.getByTestId("hero-remaining")).toHaveText(/₹/, { timeout: 20_000 });
  for (const width of [390, 1024]) {
    await page.setViewportSize({ width, height: 800 });
    for (const path of ["/", "/transactions", "/settings/profile"]) {
      await page.goto(path);
      await expect(path === "/" ? page.getByTestId("hero-remaining") : page.getByText("WWWWW").first()).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), `${path} ${width}`).toBeLessThanOrEqual(0);
    }
  }
});

test("the command bar finds, drafts and never saves by itself", async ({ page }) => {
  await page.route("**/rest/v1/transactions*", (r) => (r.request().method() === "GET" ? r.continue() : r.fulfill({ status: 500, json: { message: "blocked by the test" } })));
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/login?demo=1");
  await expect(page.getByTestId("hero-remaining")).toBeVisible({ timeout: 20_000 });
  const bar = page.getByRole("combobox"), shot = async (name: string) => { if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${name}.png` }); };
  await page.keyboard.press("Control+k");
  await shot("cmd-empty");
  await bar.fill("swiggy");
  await expect(page.getByRole("group", { name: "Transactions" })).toContainText(/matches|newest/, { timeout: 10_000 });
  await shot("cmd-txns");
  await bar.fill("spent 250 on zomato");
  await expect(page.getByText("Draft · not saved yet")).toBeVisible();
  await shot("cmd-draft");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("alert").filter({ hasText: "Not saved." })).toBeVisible();
  await bar.fill("xqzv");
  await expect(page.getByText("Nothing matches “xqzv”")).toBeVisible();
  await page.setViewportSize({ width: 1024, height: 700 });
  await shot("cmd-none");
});
