import { describe, expect, it } from "vitest";
import { computeBudget, type BudgetSettings, type SpendEntry } from "./budget";

const brief: BudgetSettings = {
  monthlySalary: 8500000,
  fixed: [
    { name: "Rent", amount: 2200000 },
    { name: "Bills", amount: 400000 },
    { name: "Insurance", amount: 250000 },
  ],
  variable: [
    { name: "Food", amount: 220000 },
    { name: "Travel", amount: 100000 },
  ],
  savings: { mode: "percent", value: 20 },
  emergencyFund: 5000000,
};
const spend = (amount: number, localDate: string, countsAgainstPocket = true): SpendEntry => ({
  amount,
  localDate,
  countsAgainstPocket,
});
const TODAY = "2026-12-21";
const base = [spend(2710000, "2026-12-10"), spend(42000, TODAY)];

describe("computeBudget", () => {
  it("computes the brief example", () => {
    expect(computeBudget(brief, base, TODAY)).toMatchObject({
      pool: 3630000,
      savings: 1700000,
      daysRemaining: 11,
      dailyAllowance: 83636,
      remainingToday: 41636,
      tomorrowAllowance: 87800,
      poolRemaining: 878000,
      health: "healthy",
    });
  });

  it("flags at_risk when spending outpaces the month", () => {
    const r = computeBudget(brief, [spend(3000000, "2026-12-15"), spend(42000, TODAY)], TODAY);
    expect(r.health).toBe("at_risk");
  });

  it("allows remainingToday to go negative", () => {
    const r = computeBudget(brief, [spend(2710000, "2026-12-10"), spend(95636, TODAY)], TODAY);
    expect(r.remainingToday).toBe(-12000);
    expect(r.tomorrowAllowance).toBe(82436);
  });

  it("ignores other months, future dates and non-pocket spends", () => {
    const r = computeBudget(
      brief,
      [
        ...base,
        spend(999999, "2026-11-30"),
        spend(999999, "2026-12-25"),
        spend(999999, "2026-12-12", false),
      ],
      TODAY,
    );
    expect(r.spentBeforeToday).toBe(2710000);
    expect(r.spentToday).toBe(42000);
  });

  it("last day: allowance is the whole pool, tomorrow is 0", () => {
    const r = computeBudget(brief, [], "2026-12-31");
    expect(r.daysRemaining).toBe(1);
    expect(r.dailyAllowance).toBe(r.pool);
    expect(r.tomorrowAllowance).toBe(0);
  });

  it("over-committed: pool 0, gap shown, critical", () => {
    const s: BudgetSettings = {
      monthlySalary: 5000000,
      fixed: [{ name: "Rent", amount: 4500000 }],
      variable: [],
      savings: { mode: "percent", value: 20 },
      emergencyFund: 0,
    };
    const r = computeBudget(s, [], TODAY);
    expect(r).toMatchObject({ pool: 0, overCommittedBy: 500000, dailyAllowance: 0, health: "critical" });
  });

  it("dips into the emergency fund when the pool is exhausted", () => {
    const r = computeBudget(brief, [spend(3754000, "2026-12-10")], TODAY);
    expect(r).toMatchObject({ emergencyUsed: 124000, emergencyRemaining: 4876000, dailyAllowance: 0 });
  });

  it("is unconfigured with zero salary and has no NaN/Infinity", () => {
    const s: BudgetSettings = { ...brief, monthlySalary: 0, fixed: [], variable: [] };
    const r = computeBudget(s, [spend(100, TODAY)], TODAY);
    expect(r.health).toBe("unconfigured");
    expect(r.pool).toBe(0);
    for (const v of Object.values(r)) {
      if (typeof v === "number") expect(Number.isFinite(v)).toBe(true);
    }
  });

  it("supports amount-mode savings", () => {
    const r = computeBudget({ ...brief, savings: { mode: "amount", value: 1000000 } }, [], TODAY);
    expect(r.savings).toBe(1000000);
  });
});
