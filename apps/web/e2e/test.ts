import { test as base } from "@playwright/test";

export { expect } from "@playwright/test";
/** The demo has a task that reminds at 5 PM. Whatever the time is, its card is closed so it can't cover what a check clicks on. */
export const test = base.extend({
  page: async ({ page }, use) => {
    const card = page.getByRole("region", { name: "Reminder" });
    await page.addLocatorHandler(card, () => card.getByRole("button", { name: "Dismiss" }).click());
    await use(page);
  },
});
