import { expect, test, type Page } from "@playwright/test";

const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*", "access-control-expose-headers": "*" };
const shot = async (page: Page, name: string) => { if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${name}.png` }); };

/** The demo is shared: nothing here may be saved, so every write is answered by the test. */
async function open(page: Page, profile: object) {
  const saved: object[] = [];
  let me: object = profile;
  const due = new Date(Date.now() + 9 * 60_000).toISOString();
  await page.route(/\/(rest|storage)\/v1\//, (r) => (["GET", "OPTIONS"].includes(r.request().method()) ? r.fallback() : r.fulfill({ status: 500, headers: cors, json: { message: "blocked by the test" } })));
  await page.route(/storage\/v1\/object\/list\//, (r) => (r.request().method() === "OPTIONS" ? r.fallback() : r.fulfill({ headers: cors, json: [] })));
  await page.route(/rest\/v1\/profiles/, async (r) => {
    const q = r.request();
    if (q.method() === "OPTIONS") return r.fallback();
    if (q.method() === "PATCH") { saved.push(q.postDataJSON() as object); me = { ...me, ...(q.postDataJSON() as object) }; return r.fulfill({ headers: cors, json: [{ id: "x" }] }); }
    try { const response = await r.fetch(); await r.fulfill({ response, json: { ...((await response.json()) as object), ...me } }); } catch { /* the page moved on */ }
  });
  await page.route(/rest\/v1\/tasks/, (r) => {
    if (r.request().method() !== "GET") return r.fallback();

    return r.fulfill({ headers: cors, json: [{ id: "11111111-1111-4111-8111-111111111111", title: "Pay electricity bill", status: "todo", priority: "high", due_at: due, remind_minutes_before: 10, tags: [], repeat: "none", description: null, category_id: null, not_done_reason: null, completed_at: null, created_at: due, updated_at: due }] });
  });
  await page.route(/rest\/v1\/notifications/, (r) => (r.request().method() !== "GET" ? r.fallback() : r.fulfill({ headers: cors, json: [
    { id: "a", created_at: new Date(Date.now() - 3_600_000).toISOString(), read_at: null, payload: { category_id: "c", name: "Food", limit: 6000, spent: 6120, level: 100, month: new Date().toISOString().slice(0, 8) + "01" } },
    { id: "b", created_at: new Date(Date.now() - 4 * 86_400_000).toISOString(), read_at: new Date().toISOString(), payload: { category_id: "c", name: "Food", limit: 6000, spent: 4800, level: 80, month: new Date().toISOString().slice(0, 8) + "01" } },
  ] })));
  await page.goto("/login?demo=1");
  await expect(page.getByTestId("hero-remaining")).toBeVisible({ timeout: 20_000 });
  return saved;
}

test("a reminder comes up, waits in the bell, and quiet hours are kept", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const saved = await open(page, { quiet_hours: null });
  const card = page.getByRole("region", { name: "Reminder" });
  await expect(card).toContainText("Pay electricity bill");
  await shot(page, "rem-card");
  await page.setViewportSize({ width: 390, height: 844 });
  await shot(page, "rem-card-390");
  await card.getByRole("button", { name: "Dismiss" }).click();
  await page.getByRole("button", { name: "Notifications, 1 new" }).click();
  const list = page.getByRole("dialog", { name: "Notifications" });
  await expect(list).toContainText("Food went over its limit");
  await shot(page, "bell-390");
  await page.setViewportSize({ width: 1440, height: 900 });
  await shot(page, "bell");
  await list.getByRole("link", { name: /Quiet hours/ }).click();
  await page.getByRole("switch", { name: /^Quiet hours/ }).click();
  await expect(page.getByLabel("From")).toHaveValue("22:30");
  expect(saved.at(-1)).toEqual({ quiet_hours: { from: "22:30", until: "07:00", urgent: true } });
  await page.getByRole("switch", { name: /^Quiet hours/ }).scrollIntoViewIfNeeded();
  await shot(page, "quiet");
  await page.goto("/tasks");
  await page.getByText("Pay electricity bill").first().click();
  await expect(page.getByRole("combobox", { name: "Reminder" })).toHaveValue("10");
  await shot(page, "rem-panel");
});

test("a photo is cropped here, and deleting the account asks three times", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await open(page, { is_demo: false, quiet_hours: { from: "00:00", until: "23:59", urgent: false } });
  await page.goto("/settings/profile");
  await page.getByLabel("Profile photo").setInputFiles({ name: "me.png", mimeType: "image/png", buffer: await page.screenshot() });
  const frame = page.getByRole("img", { name: /^Your picture/ });
  await expect(frame).toBeVisible();
  await page.getByRole("button", { name: "Rotate" }).click();
  await frame.press("ArrowUp");
  await shot(page, "photo");
  await page.getByRole("button", { name: "Save photo" }).click();
  await expect(page.getByRole("alert")).toContainText("Not saved");
  page.on("dialog", (d) => void d.accept());
  await page.goto("/settings/delete");
  await shot(page, "delete-1");
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByLabel("Type DELETE to confirm").fill("DELETE");
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("button", { name: "Delete my account" })).toBeDisabled();
  await page.getByLabel("Your password").fill("not-the-password-1");
  await page.getByRole("button", { name: "Delete my account" }).click();
  await expect(page.getByRole("alert")).toContainText("That password is wrong. Nothing was removed.");
  await page.setViewportSize({ width: 390, height: 844 });
  await shot(page, "delete-3-390");
});
