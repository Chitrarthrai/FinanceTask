import { describe, expect, it } from "vitest";
import { computeBudget, type BudgetSettings, type SpendEntry } from "./budget";
import { budgetOn, costStatus, leftToday, monthlyShare, planAfter, planTimeline, ranOutOn, spentBeforeBudget, waitingBudget, type BudgetVersion } from "./plan";
import { heroView } from "./hero";
import { nextOccurrence } from "./recurrence";
import { daysUnderBudget, monthTimeline } from "./timeline";

const base: BudgetSettings = {
  monthlySalary: 8500000, fixed: [{ name: "Fixed", amount: 2850000 }], variable: [{ name: "Bills", amount: 320000 }],
  savings: { mode: "percent", value: 20 }, emergencyFund: 5000000,
};
const raised = { ...base, monthlySalary: 9000000 };
const none = { ...base, monthlySalary: 0 };
const v = (startsOn: string, settings = base, alreadySpent = 0): BudgetVersion => ({ startsOn, settings, alreadySpent });
const spend = (localDate: string, amount: number): SpendEntry => ({ localDate, amount, countsAgainstPocket: true });
const spends = [spend("2026-12-10", 2710000), spend("2026-12-21", 42000)];

describe("when the month's money is gone", () => {
  const plan = [v("2000-01-01")]; // 36,300 a month
  it("knows the day it ran out, also after a refund-like delete or a bigger budget", () => {
    expect(ranOutOn(plan, spends, "2026-12-21")).toBeNull();
    const gone = [spend("2026-12-10", 3000000), spend("2026-12-19", 700000), spend("2026-12-21", 100)];
    expect(ranOutOn(plan, gone, "2026-12-21")).toBe("2026-12-19");
    expect(ranOutOn(plan, gone, "2026-12-18")).toBeNull();
    // The raise brought money back on the 20th, and the 21st used that up too.
    expect(ranOutOn([...plan, v("2026-12-20", raised)], [...gone, spend("2026-12-21", 400000)], "2026-12-21")).toBe("2026-12-21");
  });
  it("doesn't count days with nothing to spend as under budget", () => {
    const days = planTimeline(plan, [spend("2026-12-01", 3700000)], "2026-12-05");
    expect(daysUnderBudget(days)).toBe(0);
  });
  it("has 0 left, never less; a normal day can still be over", () => {
    expect(leftToday(budgetOn(plan, [spend("2026-12-21", 3700000)], "2026-12-21"))).toBe(0);
    expect(leftToday(budgetOn(plan, [spend("2026-12-21", 400000)], "2026-12-21"))).toBeLessThan(0);
  });
});

describe("budgetOn", () => {
  it("equals the plain calculation when the budget never changed", () => {
    for (const day of ["2026-12-01", "2026-12-10", "2026-12-21", "2026-12-31"]) {
      expect(budgetOn([v("2000-01-01")], spends, day)).toEqual(computeBudget(base, spends, day));
    }
    expect(planTimeline([v("2000-01-01")], spends, "2026-12-21")).toEqual(monthTimeline(base, spends, "2026-12-21"));
  });

  it("a change made today leaves today and every past day alone, and tomorrow gets the design's numbers", () => {
    const plan = [v("2026-12-22", raised), v("2000-01-01")]; // any order
    const today = budgetOn(plan, spends, "2026-12-21");
    expect(today.remainingToday).toBe(41636);
    expect(today.pool).toBe(3630000);
    expect(today.tomorrowAllowance).toBe(127800); // the board: 878.00 -> 1,278.00
    expect(budgetOn(plan, spends, "2026-12-22").dailyAllowance).toBe(127800);
    expect(budgetOn(plan, spends, "2026-12-09")).toEqual(budgetOn([v("2000-01-01")], spends, "2026-12-09"));
  });

  it("starting mid-month counts what was already spent, from the start day on", () => {
    const plan = [v("2026-12-01", none), v("2026-12-24", base, 2800000)];
    // 36,300 - 28,000 = 8,300 over 8 days
    expect(budgetOn(plan, [], "2026-12-24")).toMatchObject({ dailyAllowance: 103750, spentToday: 0 });
    expect(budgetOn(plan, [], "2026-12-23").health).toBe("unconfigured");
    // The next month starts clean.
    expect(budgetOn(plan, [], "2027-01-01").dailyAllowance).toBe(Math.floor(3630000 / 31));
  });

  it("keeps what was already spent when the budget changes later that month", () => {
    const plan = [v("2026-12-24", base, 2800000), v("2026-12-26", raised, 2800000)];
    expect(budgetOn(plan, [], "2026-12-26").poolRemaining).toBe(4030000 - 2800000);
  });

  it("before any version there is no budget", () => {
    expect(budgetOn([v("2026-12-24")], spends, "2026-12-20").health).toBe("unconfigured");
    expect(budgetOn([], spends, "2026-12-20").health).toBe("unconfigured");
  });

  it("moving a category out of pocket money starts tomorrow", () => {
    // 1,150 spent earlier in a category that was a bill until today (the 21st) and is pocket money from tomorrow.
    const moved: SpendEntry = { localDate: "2026-12-12", amount: 115000, countsAgainstPocket: true, countedBefore: [{ until: "2026-12-21", counts: false }] };
    const b = budgetOn([v("2000-01-01")], [...spends, moved], "2026-12-21");
    expect(b.remainingToday).toBe(41636);
    expect(b.tomorrowAllowance).toBe(76300); // the board: 878.00 -> 763.00
    expect(budgetOn([v("2000-01-01")], [...spends, moved], "2026-12-22").dailyAllowance).toBe(76300);
  });
});

// The same rule as record_budget_version() in the database.
describe("planAfter", () => {
  it("a change starts tomorrow and replaces one already waiting", () => {
    const plan = [v("2000-01-01"), v("2026-12-22", { ...base, monthlySalary: 1 })];
    expect(planAfter(plan, raised, "2026-12-21")).toEqual({ startsOn: "2026-12-22", plan: [v("2000-01-01"), v("2026-12-22", raised)] });
  });
  it("a first budget starts today, and can be corrected that day", () => {
    expect(planAfter([v("2000-01-01", none)], base, "2026-12-21").startsOn).toBe("2026-12-21");
    expect(planAfter([v("2000-01-01", none), v("2026-12-21")], raised, "2026-12-21")).toEqual({ startsOn: "2026-12-21", plan: [v("2000-01-01", none), v("2026-12-21", raised)] });
    expect(planAfter([], base, "2026-12-21")).toEqual({ startsOn: "2026-12-21", plan: [v("2026-12-21")] });
  });
  it("keeps what was already spent before the budget began", () => {
    expect(planAfter([v("2026-12-20", base, 500)], raised, "2026-12-24").plan[1]).toEqual(v("2026-12-25", raised, 500));
  });
});

it("over today, but a bigger budget starts tomorrow: says the allowance rises", () => {
  const b = budgetOn([v("2000-01-01"), v("2026-12-22", { ...base, monthlySalary: 20000000 })], [spend("2026-12-10", 2710000), spend("2026-12-21", 95636)], "2026-12-21");
  expect(b.remainingToday).toBeLessThan(0);
  expect(heroView(b, "INR").tip).toMatch(/^Tomorrow's allowance rises to/);
});

it("a budget waiting for tomorrow gives its daily amount, also across a month's end; no difference is nothing to say", () => {
  const old = v("2000-01-01");
  expect(waitingBudget([old, v("2026-12-22", raised)], spends, "2026-12-21")).toBe(127800);
  expect(waitingBudget([old, v("2027-01-01", raised)], spends, "2026-12-31")).toBe(130000);
  expect(waitingBudget([old, v("2026-12-22")], spends, "2026-12-21")).toBeNull();
  expect(waitingBudget([old], spends, "2026-12-21")).toBeNull();
});

describe("planTimeline", () => {
  it("days before the budget began are marked, and never count as under budget", () => {
    const days = planTimeline([v("2026-12-20")], [], "2026-12-24");
    expect(days[0]).toEqual({ date: "2026-12-01", spent: 0, allowance: 0, noBudget: true });
    expect(days[19]!.noBudget).toBeUndefined();
    expect(daysUnderBudget(days)).toBe(5);
  });
});

describe("costs with a due date", () => {
  it("a yearly cost is set aside in twelve parts", () => {
    expect(monthlyShare(240000)).toBe(20000);
    expect(monthlyShare(100000)).toBe(8334); // rounded up, so twelve parts always cover it
  });
  const rent = { name: "Rent", amount: 2200000, dueDay: 1 };
  it("paid this month: says when, and what comes next", () => {
    expect(costStatus(rent, [{ localDate: "2026-12-01", amount: 2200000 }], "2026-12-21")).toEqual({ paidOn: "2026-12-01", billed: 2200000, expected: 0, due: "2027-01-01" });
  });
  it("not paid yet: due this month, clamped to a short month's last day", () => {
    expect(costStatus({ name: "Internet", amount: 100000, dueDay: 28 }, [], "2026-12-21")).toEqual({ paidOn: null, billed: 0, expected: 100000, due: "2026-12-28" });
    expect(costStatus({ name: "x", amount: 1, dueDay: 31 }, [], "2027-02-10").due).toBe("2027-02-28");
  });
  it("part of an estimate billed: the rest is still expected", () => {
    expect(costStatus({ name: "Electricity", amount: 220000 }, [{ localDate: "2026-12-10", amount: 144000 }], "2026-12-21")).toEqual({ paidOn: "2026-12-10", billed: 144000, expected: 76000, due: null });
  });
  it("a yearly cost is due once a year, for the whole amount", () => {
    const line = { name: "Insurance", amount: 20000, yearly: 240000, dueDay: 23, dueMonth: 12 };
    expect(costStatus(line, [], "2026-12-21")).toMatchObject({ expected: 240000, due: "2026-12-23" });
    expect(costStatus(line, [{ localDate: "2026-12-20", amount: 240000 }], "2026-12-21")).toMatchObject({ expected: 0, due: "2027-12-23" });
    expect(costStatus(line, [], "2026-12-24")).toMatchObject({ expected: 240000, due: "2026-12-23" }); // late, not next year's
    expect(costStatus(line, [], "2027-03-01")).toMatchObject({ expected: 0, due: "2027-12-23" });
  });
});

it("a yearly repeat keeps its day, and 29 February comes back in leap years", () => {
  expect(nextOccurrence({ frequency: "yearly", anchorDate: "2026-12-21" }, "2026-12-21")).toBe("2027-12-21");
  const leap = { frequency: "yearly" as const, anchorDate: "2024-02-29" };
  expect(nextOccurrence(leap, "2024-02-29")).toBe("2025-02-28");
  expect(nextOccurrence(leap, "2027-12-31")).toBe("2028-02-29");
});
it("what was spent before the budget shows only in the month it began", () => {
  const settings = { monthlySalary: 5000000, fixed: [], variable: [], savings: { mode: "percent" as const, value: 0 }, emergencyFund: 0 };
  const plan = [{ startsOn: "2026-12-10", settings, alreadySpent: 90000 }];
  expect(["2026-12-09", "2026-12-20", "2027-01-05"].map((d) => spentBeforeBudget(plan, d))).toEqual([0, 90000, 0]);
});
