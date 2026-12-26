import type { Page } from "@playwright/test";
import { expect, test } from "./test";

/** Nobody is signed up and nothing is sent or saved: every such request is answered here. */
const SUPABASE = /\/(rest|auth|storage)\/v1\//;
/** How far text or a control reaches past the page. The page itself clips, so its own width says nothing. */
const over = (page: Page) => page.evaluate(() => Math.max(0, ...[...document.querySelectorAll("h1,h2,p,a,button,input,label,li")].map((e) => e.getBoundingClientRect()).filter((r) => r.width > 1).map((r) => Math.max(r.right - window.innerWidth, -r.left))));
const shot = async (page: Page, name: string, width: number) => {
  if (!process.env.SHOTS) return;
  for (const colorScheme of ["dark", "light"] as const) { await page.emulateMedia({ colorScheme }); await page.screenshot({ path: `${process.env.SHOTS}/${name}-${width}-${colorScheme}.png`, fullPage: true }); }
};
const user = { id: "00000000-0000-4000-8000-000000000001", aud: "authenticated", role: "authenticated", email: "new@example.com", app_metadata: {}, user_metadata: {}, created_at: "2026-12-01T00:00:00Z" };

for (const width of [320, 390, 768, 1024, 1440]) {
  test(`the first visit fits ${width}px, from the start page to a finished budget`, async ({ page, context }) => {
    test.setTimeout(60_000);
    await page.setViewportSize({ width, height: 900 });
    await page.clock.setFixedTime(new Date("2026-12-21T06:00:00Z"));
    let budget: Record<string, unknown> | null = null;
    await context.route(SUPABASE, async (r) => {
      const url = new URL(r.request().url()), method = r.request().method(), json = (body: unknown, status = 200) => r.fulfill({ status, json: body, headers: { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*" } });
      if (method === "OPTIONS") return json({});
      if (url.pathname.endsWith("/signup")) return json({ ...user, identities: [{}] });
      if (url.pathname.endsWith("/token")) return json({ access_token: `x.${btoa(JSON.stringify({ sub: user.id, exp: 4102444800 }))}.x`, token_type: "bearer", expires_in: 360000, expires_at: 4102444800, refresh_token: "r", user });
      if (url.pathname.endsWith("/user")) return json(user);
      const one = r.request().headers().accept?.includes("vnd.pgrst.object");
      if (url.pathname.endsWith("/profiles")) return json({ id: user.id, full_name: "Asha", timezone: "Asia/Kolkata", currency: "INR", is_demo: false });
      if (url.pathname.endsWith("/budget_settings") && method === "POST") { budget = r.request().postDataJSON() as Record<string, unknown>; return json([{ user_id: user.id }], 201); }
      if (url.pathname.endsWith("/budget_versions") && budget) return json([{ starts_on: "2026-12-21", ...budget }]);
      if (url.pathname.endsWith("/budget_settings") && budget) return json(one ? budget : [budget]);
      return json(one ? null : []);
    });
    const fits = async (name: string) => { expect(await over(page), name).toBeLessThanOrEqual(0); await shot(page, name, width); };

    await page.goto("/");
    await expect(page.getByText("₹416.36")).toBeVisible();
    await fits("landing");
    for (const p of ["terms", "privacy", "nowhere"]) { await page.goto(`/${p}`); await expect(page.getByRole("heading", { level: 1 })).toBeVisible(); await fits(p); }
    await page.goto("/login?signup=1");
    await page.getByLabel("Email").fill(user.email);
    await page.getByLabel("Password", { exact: true }).fill("a long phrase 1");
    await page.getByRole("checkbox", { name: /^I agree/ }).check();
    await fits("signup");
    await page.getByRole("button", { name: "Create account" }).click();
    await expect(page.getByRole("heading", { name: "Check your inbox" })).toBeVisible();
    await fits("inbox");
    await page.goto("/reset-password#error=access_denied&error_code=otp_expired");
    await expect(page.getByRole("heading", { name: "This link no longer works" })).toBeVisible();
    await fits("old-link");

    await page.getByRole("button", { name: "Back to sign in" }).click();
    await page.getByLabel("Email").fill(user.email);
    await page.getByLabel("Password", { exact: true }).fill("a long phrase 1");
    await fits("signin");
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await page.getByRole("link", { name: /^Set up my budget/ }).click({ timeout: 15_000 });
    await page.getByLabel("Salary each month").fill("85000");
    await fits("setup1");
    await page.keyboard.press("Enter");
    for (const [n, v] of [["Rent", "22000"], ["Maid", "4000"], ["Insurance", "2500"]]) await page.getByLabel(`${n}, each month`).fill(v);
    await fits("setup2");
    expect(await page.getByLabel("Rent, each month").evaluate((e) => e.scrollWidth - e.clientWidth), "the amount can be read").toBeLessThanOrEqual(0);
    await page.getByRole("link", { name: "Finish later" }).click();
    await page.getByRole("link", { name: "Continue · Fixed costs" }).click();
    await page.getByRole("button", { name: "Next · Changing bills" }).click();
    await page.getByLabel("Electricity, each month").fill("2200");
    await page.goBack();
    await expect(page.getByLabel("Rent, each month"), "Back goes one step back").toHaveValue("22000");
    await page.getByRole("button", { name: "Next · Changing bills" }).click();
    await page.getByRole("button", { name: "Back to Fixed costs" }).click();
    await page.getByRole("button", { name: "Next · Changing bills" }).click();
    await expect(page.getByLabel("Electricity, each month")).toHaveValue("2200");
    await page.getByRole("button", { name: "Next · Set aside" }).click();
    await fits("setup4");
    await page.getByRole("button", { name: "Next · Already spent" }).click();
    await page.getByLabel("Spent since 1 December").fill("27520");
    await fits("setup5");
    await page.getByRole("button", { name: "Finish · see today" }).click();
    // 85,000 − 28,500 − 2,200 − 17,000 = 37,300, less 27,520, over 11 days
    await expect(page.getByTestId("hero-remaining")).toHaveText("₹889.09");
    expect(budget).toMatchObject({ monthly_salary: 85000, already_spent: 27520, savings_value: 20 });
  });
}
