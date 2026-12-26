import type { Page } from "@playwright/test";
import { expect, test } from "./test";

/** Reads the live demo. Saving a note is answered here, every other write is stopped. */
const over = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
for (const width of [320, 390, 768, 1024, 1440]) {
  test(`Notes fit ${width}px: read, write, search`, async ({ page, context }) => {
    test.setTimeout(60_000);
    let fail = false;
    await context.route(/\/(rest|storage)\/v1\//, async (r) => {
      const q = r.request();
      if (["GET", "HEAD", "OPTIONS"].includes(q.method())) return r.fallback();
      if (fail || q.method() !== "POST" || !q.url().includes("/notes")) return r.abort();
      return r.fulfill({ status: 201, json: [{ ...q.postDataJSON() as object, updated_at: new Date().toISOString() }], headers: { "access-control-allow-origin": "*" } });
    });
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/login?demo=1");
    await expect(page.getByTestId("hero-remaining")).toHaveText(/₹/, { timeout: 20_000 });
    const fits = async (name: string) => {
      expect(await over(page), name).toBeLessThanOrEqual(0);
      if (process.env.SHOTS) for (const colorScheme of ["dark", "light"] as const) { await page.emulateMedia({ colorScheme }); await page.screenshot({ path: `${process.env.SHOTS}/${name}-${width}-${colorScheme}.png`, fullPage: true }); }
    };
    if (width < 1024) {
      await page.getByRole("navigation", { name: "Main" }).last().getByRole("link", { name: "Tasks" }).click();
      await page.getByRole("navigation", { name: "Tasks" }).getByRole("link", { name: "Notes" }).click();
    } else await page.getByRole("link", { name: "Notes", exact: true }).click();
    const goa = page.getByRole("listitem").filter({ hasText: "Goa trip" });
    await expect(goa).toBeVisible({ timeout: 15_000 });
    await fits("notes");
    await goa.getByRole("link").click();
    await expect(page.getByLabel("Title")).toHaveValue("Goa trip");
    await page.getByLabel("Text", { exact: true }).press("End");
    await page.getByLabel("Text", { exact: true }).pressSequentially(" Call Kabir.");
    await expect(page.getByText(/^✓ Saved/)).toBeVisible();
    await fits("note");
    fail = true;
    await page.getByLabel("Title").pressSequentially("!");
    await expect(page.getByText("Couldn't save. Your text is safe on this device.")).toBeVisible();
    await fits("note-failed");
    if (width < 1024) await page.getByRole("link", { name: "Back to all notes" }).click();
    await page.getByLabel("Search notes").fill("kindle");
    await expect(page.getByText("1 note mentions “kindle”")).toBeVisible();
    await page.getByLabel("Search notes").fill("passport");
    await expect(page.getByText("No notes mention “passport”")).toBeVisible();
    await fits("notes-none");
  });
}
