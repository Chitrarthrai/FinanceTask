import { expect, it } from "vitest";
import { bestAndHardest, bestRun, percentOf, compareSpending, insights, yearMonths, type Spending } from "./analytics";
import type { BudgetSettings } from "./budget";
import type { TimelineDay } from "./timeline";

const s = (name: string, amount: number, limit: number | null = null): Spending => ({ id: name, name, color: null, amount, limit });
/** December 2026 starts on a Tuesday. */
const days = (spent: (number | null)[], allowance = 100000): TimelineDay[] => spent.map((v, i) => ({ date: `2026-12-${String(i + 1).padStart(2, "0")}`, spent: v, allowance }));

it("compares by category, with what is new and what is gone", () => {
  const c = compareSpending([s("Food", 516000), s("Pets", 1000)], [s("Food", 397000), s("Gifts", 300000)]);
  expect(c.map((x) => [x.name, x.amount, x.before, x.percent])).toEqual([["Food", 516000, 397000, 30], ["Gifts", 0, 300000, -100], ["Pets", 1000, 0, null]]);
});
it("finds the best run of days", () => {
  expect(bestRun(days([1, 200000, 1, 1, 1, 200000, 1]))).toEqual({ days: 3, from: "2026-12-03", to: "2026-12-05" });
  expect(bestRun(days([200000]))).toBeNull();
});
it("says what stands out against last month, today not counted as closed", () => {
  const out = insights({
    month: "2026-12", open: true, days: days([50000, 150000, 50000, 50000, 900000, null, null]), compared: true, currency: "INR",
    changes: compareSpending([s("Food", 516000, 600000), s("Shopping", 344000)], [s("Food", 397000), s("Shopping", 430000)]), topShop: () => ({ name: "Swiggy", amount: 200000 }),
  });
  expect(out).toEqual([
    { tone: "warn", title: "Food is 30% higher than November", detail: "₹5,160 against ₹3,970. Swiggy is ₹2,000 of it." },
    { tone: "good", title: "3 of 4 days closed under budget", detail: "Best run: 2 days, 3 Dec to 4 Dec." },
    { tone: "good", title: "Shopping is down 20%", detail: "₹860 less than November so far." },
  ]);
});
it("days before the first budget are not counted as days under it", () => {
  const some = days([1, 1, 1, 1, 1, 1, null]).map((d, i) => ({ ...d, ...(i < 2 ? { noBudget: true as const } : {}) }));
  const out = insights({ month: "2026-12", open: true, days: some, compared: false, currency: "INR", changes: [], topShop: () => null });
  expect(out[0].title).toBe("3 of 3 days closed under budget");
});
it("in a first month it looks at limits and weekends instead", () => {
  const out = insights({ month: "2026-12", open: true, days: [...days([1000, 1000, 1000, 1000, 90000, 90000, 1000]), ...days(Array(9).fill(null))], compared: false, currency: "INR", changes: compareSpending([s("Food", 516000, 600000)], []), topShop: () => null });
  expect(out.map((i) => i.title)).toEqual(["Food is at 86% of its limit", "6 of 6 days closed under budget", "Weekends took 97% of your spending"]);
  expect(out[0].detail).toBe("₹5,160 of ₹6,000, with 9 days to come.");
});

const settings: BudgetSettings = { monthlySalary: 100000, fixed: [{ name: "Rent", amount: 50000 }], variable: [], savings: { mode: "percent", value: 0 }, emergencyFund: 0 };
const e = (localDate: string, amount: number, kind: "income" | "pocket" | "bill") => ({ localDate, amount, income: kind === "income", spend: { localDate, amount, countsAgainstPocket: kind === "pocket" } });
it("adds up a year month by month, bills included, up to today", () => {
  const plan = [{ startsOn: "2026-09-01", settings, alreadySpent: 0 }];
  const months = yearMonths("2026", plan, [
    e("2026-09-01", 100000, "income"), e("2026-09-02", 50000, "bill"), e("2026-09-03", 60000, "pocket"),
    e("2026-10-01", 100000, "income"), e("2026-10-02", 50000, "bill"), e("2026-10-31", 20000, "pocket"),
    e("2026-11-01", 100000, "income"), e("2026-11-10", 1000, "pocket"), e("2026-11-25", 999, "pocket"),
  ], "2026-11-20");
  expect(months).toHaveLength(11);
  expect(months[7].empty).toBe(true);
  expect(months[8]).toMatchObject({ month: "2026-09", income: 100000, spent: 110000, saved: -10000, left: -10000, closed: true });
  expect(months[9]).toMatchObject({ spent: 70000, saved: 30000, left: 30000 });
  expect(months[10]).toMatchObject({ spent: 1000, closed: false, empty: false });
  expect(bestAndHardest(months)).toMatchObject({ best: { month: "2026-10" }, hardest: { month: "2026-09" } });
  expect(bestAndHardest(months.slice(0, 9))).toBeNull();
});
it("rounds a share of a limit down, the same everywhere", () => expect([percentOf(5910, 6000), percentOf(5999, 6000), percentOf(6010, 6000), percentOf(29, 100), percentOf(1, 0)]).toEqual([98, 99, 100, 29, 0]));
