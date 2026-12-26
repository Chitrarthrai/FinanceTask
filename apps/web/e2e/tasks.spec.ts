import type { BrowserContext } from "@playwright/test";
import { expect, test } from "./test";

type Row = Record<string, unknown> & { id: string; status: string; title?: string };
/** The demo is shared, so its tasks are read once and every change stays in this browser. */
async function privateTasks(context: BrowserContext) {
  let rows: Row[] | null = null;
  await context.route(/rest\/v1\/tasks/, async (r) => {
    const q = r.request(), url = new URL(q.url()), json = (body: unknown, status = 200) => r.fulfill({ status, json: body, headers: { "access-control-allow-origin": "*" } });
    if (q.method() === "OPTIONS") return r.continue();
    try {
      if (!rows) { const all = new URL(url.origin + url.pathname + "?select=*&deleted_at=is.null"); rows = (await (await r.fetch({ url: all.href, method: "GET", postData: undefined })).json()) as Row[]; }
      const now = new Date().toISOString();
      if (q.method() === "POST") {
        const row = { priority: "medium", status: "todo", tags: [], repeat: "none", description: null, due_at: null, remind_minutes_before: null, category_id: null, not_done_reason: null, completed_at: null, deleted_at: null, repeats_task_id: null, id: crypto.randomUUID(), created_at: now, updated_at: now, ...(q.postDataJSON() as object) } as Row;
        rows.push(row);
        return await json([row], 201);
      }
      if (q.method() === "PATCH") {
        const row = rows.find((t) => `eq.${t.id}` === url.searchParams.get("id"))!;
        Object.assign(row, q.postDataJSON(), { updated_at: now });
        row.completed_at = row.status === "done" ? (q.postDataJSON() as Row).completed_at ?? now : null;
        return await json([row]);
      }
      const from = url.searchParams.getAll("due_at").find((v) => v.startsWith("gte."))?.slice(4);
      return await json(rows.filter((t) => !t.deleted_at && (!from || t.due_at) && (url.searchParams.get("status") ? ["todo", "in_progress"].includes(t.status) : true)));
    } catch { /* the page moved on */ }
  });
}

test.beforeEach(async ({ context, page }) => {
  await privateTasks(context);
  await page.goto("/login?demo=1");
  await expect(page.getByTestId("hero-remaining")).toHaveText(/₹/, { timeout: 20_000 });
});

test("tasks: add, drag, reschedule, delete and undo across pages", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/tasks");
  await page.getByRole("button", { name: "+ New task" }).click();
  await page.getByLabel("Title").fill("Call Riya");
  await page.keyboard.press("Enter");
  await expect(page.getByText(/Added “Call Riya”/)).toBeVisible();
  await page.getByRole("button", { name: "Close" }).click();
  const todo = page.getByRole("region", { name: "To do" }), doing = page.getByRole("region", { name: "In progress" });
  await todo.getByText("Call Riya").dragTo(doing);
  await expect(doing.getByText("Call Riya")).toBeVisible();
  await page.getByRole("button", { name: "Move “Call Riya”" }).click();
  await page.getByRole("menuitem", { name: "Not done…" }).click();
  await page.getByText("No time", { exact: true }).last().click();
  await page.getByRole("button", { name: "Save & reschedule" }).click();
  await expect(page.getByRole("region", { name: "Not done" }).getByText(/rescheduled to/)).toBeVisible();
  await todo.getByText("Call Riya").click();
  await page.getByRole("button", { name: "Delete" }).click();
  await expect(todo.getByText("Call Riya")).toHaveCount(0);
  await page.getByRole("link", { name: "Home" }).click();
  await page.getByRole("button", { name: /Undo/ }).click();
  await page.getByRole("link", { name: "Tasks" }).first().click();
  await expect(todo.getByText("Call Riya")).toBeVisible();
});

test("tasks: a typed date, the keyboard, and the panel beside the board", async ({ page }) => {
  const sent: Record<string, unknown>[] = [];
  page.on("request", (r) => { if (r.method() === "PATCH" && r.url().includes("/tasks")) sent.push(r.postDataJSON() as Record<string, unknown>); });
  await page.setViewportSize({ width: 1024, height: 768 });
  await page.goto("/tasks?view=board");
  const card = page.getByRole("region", { name: "To do" }).getByRole("article").first().getByRole("button").first();
  await card.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: "Edit task" })).toBeFocused();
  // Beside the panel, a title keeps room for words.
  for (const c of await page.getByRole("article").all()) expect((await c.boundingBox())!.width).toBeGreaterThan(190);
  await page.getByLabel("Due date").focus();
  await page.keyboard.type("05012027", { delay: 60 });
  await expect(page.getByText("✓ Saved")).toBeVisible();
  const due = await page.getByLabel("Due date").inputValue();
  expect(["2027-01-05", "2027-05-01"]).toContain(due); // the field's order follows the browser's language
  expect(sent.every((p) => !p.due_at || String(p.due_at) > "2026"), JSON.stringify(sent)).toBe(true);
  sent.length = 0;
  await page.getByLabel("Title").focus(); // so the date starts at its first part again
  await page.getByLabel("Due date").focus();
  await page.keyboard.press("Backspace");
  await page.waitForTimeout(1000);
  expect(sent).toEqual([]);
  await page.keyboard.type("02");
  await expect.poll(() => sent.length).toBe(1);
  expect(sent[0]).not.toHaveProperty("repeat");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("complementary", { name: "Edit task" })).toHaveCount(0);
  expect(await page.evaluate(() => document.activeElement?.closest("[data-task]") !== null)).toBe(true);
  // From To do to Done with the keyboard alone, with focus staying on the task.
  const move = page.getByRole("region", { name: "In progress" }).getByRole("button", { name: /^Move/ }).first();
  const name = (await move.getAttribute("aria-label"))!;
  await move.focus();
  await page.keyboard.press("Enter");
  await page.keyboard.press("ArrowDown");
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/move-menu.png` });
  await page.keyboard.press("Enter");
  await expect(page.getByRole("region", { name: "Done", exact: true }).getByRole("button", { name })).toBeVisible();
  await expect.poll(() => page.evaluate(() => document.activeElement?.closest("[data-task]")?.textContent ?? document.activeElement?.tagName)).toContain(name.slice(6, -1));
});

test("tasks: typing on while one is being added loses nothing", async ({ page, context }) => {
  await context.route(/rest\/v1\/tasks/, async (r) => { if (r.request().method() === "POST") await new Promise((ok) => setTimeout(ok, 600)); await r.fallback(); });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/tasks");
  await page.getByRole("button", { name: "+ New task" }).click();
  await page.keyboard.type("Pay rent\nBuy milk\nCall mum", { delay: 40 });
  await expect(page.getByLabel("Title")).toHaveValue("Call mum");
  const todo = page.getByRole("region", { name: "To do" });
  await expect(todo.getByText("Pay rent")).toBeVisible();
  await expect(todo.getByText("Buy milk")).toBeVisible();
});

for (const width of [320, 390, 768, 1024, 1440]) {
  test(`the three task views fit ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    for (const view of ["board", "list", "calendar"]) {
      await page.goto(`/tasks?view=${view}`);
      if (width < 1024) {
        const bar = page.getByRole("navigation", { name: "Main" }).last(), box = (await bar.boundingBox())!;
        for (const link of await bar.getByRole("link").all()) { const b = (await link.boundingBox())!; expect(b.y + b.height, await link.innerText()).toBeLessThanOrEqual(box.y + box.height); }
      }
      await expect(page.getByText("Book dentist").or(page.getByRole("region", { name: "Calendar" })).first()).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), view).toBeLessThanOrEqual(0);
      if (process.env.SHOTS) for (const scheme of ["dark", "light"] as const) { await page.emulateMedia({ colorScheme: scheme }); await page.screenshot({ path: `${process.env.SHOTS}/${view}-${width}-${scheme}.png` }); }
    }
    await page.getByRole("button", { name: /^\+ (New task|Task)$/ }).click();
    await expect(page.getByRole("button", { name: "Add task" })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/add-${width}.png` });
  });
}
