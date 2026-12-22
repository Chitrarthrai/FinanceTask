import { describe, expect, it } from "vitest";
import type { BudgetSettings, SpendEntry } from "./budget";
import { computeBudget } from "./budget";
import { formatMoneyShort } from "./money";
import { heroView } from "./hero";
import { daysUnderBudget, monthTimeline, withoutSpend } from "./timeline";
import { fromLocalDateTime, toLocalTime } from "./dates";

const settings: BudgetSettings = {
  monthlySalary: 8500000,
  fixed: [{ name: "Fixed", amount: 2850000 }],
  variable: [{ name: "Variable", amount: 320000 }],
  savings: { mode: "percent", value: 20 },
  emergencyFund: 5000000,
};
const spend = (localDate: string, amount: number): SpendEntry => ({ localDate, amount, countsAgainstPocket: true });
const spends = [spend("2026-12-10", 2710000), spend("2026-12-21", 42000)];

describe("monthTimeline", () => {
  const days = monthTimeline(settings, spends, "2026-12-21");
  it("has every day of the month with that day's spend and allowance", () => {
    expect(days).toHaveLength(31);
    expect(days[0]).toEqual({ date: "2026-12-01", spent: 0, allowance: Math.floor(3630000 / 31) });
    expect(days[20]).toEqual({ date: "2026-12-21", spent: 42000, allowance: 83636 });
  });
  it("shows future days with no spend and the allowance expected from tomorrow", () => {
    expect(days[21]).toEqual({ date: "2026-12-22", spent: null, allowance: 87800 });
  });
  it("agrees with computeBudget on the 1st and the last day", () => {
    const last = monthTimeline(settings, spends, "2026-12-31");
    expect(last[30].allowance).toBe(computeBudget(settings, spends, "2026-12-31").dailyAllowance);
    expect(monthTimeline(settings, [], "2026-02-01")).toHaveLength(28);
  });
});

describe("heroView", () => {
  const at = (s: SpendEntry[], today = "2026-12-21", st = settings) => heroView(computeBudget(st, s, today), "INR");
  it("normal: what is left, and what stopping here does to tomorrow", () => {
    expect(at(spends)).toEqual({
      state: "normal",
      label: "Left to spend today",
      amount: "₹416.36",
      detail: "₹420 spent of ₹836.36 · 11 days left",
      tip: "Stop here and tomorrow rises to ₹878",
      fill: 41636 / 83636,
    });
  });
  it("warm under a quarter left", () => {
    expect(at([spends[0], spend("2026-12-21", 70000)]).state).toBe("warm");
  });
  it("over: shows the overspend and tomorrow's lower allowance", () => {
    const v = at([spends[0], spend("2026-12-21", 95636)]);
    expect(v).toMatchObject({ state: "over", label: "Over today's allowance", amount: "−₹120.00", fill: 0 });
    expect(v.tip).toBe("Tomorrow's allowance drops to ₹824.36");
  });
  it("exhausted: the emergency fund is in use", () => {
    const v = at([spend("2026-12-20", 3630000), spend("2026-12-21", 124000)]);
    expect(v).toMatchObject({ state: "exhausted", amount: "₹0.00", fill: 0 });
    expect(v.tip).toBe("Drawing from emergency fund: ₹1,240 used");
  });
  it("exhausted beyond the emergency fund says so", () => {
    expect(at([spend("2026-12-20", 3630000 + 5000100)]).tip).toBe("Emergency fund used up, and ₹1 more spent");
  });
  it("over-committed budget explains the gap", () => {
    expect(at([], "2026-12-21", { ...settings, fixed: [{ name: "x", amount: 9000000 }] }).tip).toBe(
      "Fixed costs, estimates and savings are ₹25,200 more than your salary",
    );
  });
  it("last day has no tomorrow this month", () => {
    const v = at([], "2026-12-31");
    expect(v.detail).toContain("last day of the month");
    expect(v.tip).toBeNull();
  });
  it("setup when no salary is set", () => {
    expect(at([], "2026-12-21", { ...settings, monthlySalary: 0 })).toMatchObject({ state: "setup", amount: "₹—" });
  });
});

describe("formatMoneyShort", () => {
  it("drops .00 but keeps real paise", () => {
    expect(formatMoneyShort(3630000, "INR")).toBe("₹36,300");
    expect(formatMoneyShort(83636, "INR")).toBe("₹836.36");
  });
});

describe("local date and time in a zone", () => {
  it("round-trips in IST and across the midnight boundary", () => {
    expect(fromLocalDateTime("2026-12-01", "00:30", "Asia/Kolkata")).toBe("2026-11-30T19:00:00.000Z");
    expect(toLocalTime(new Date("2026-11-30T19:00:00.000Z"), "Asia/Kolkata")).toBe("00:30");
  });
  it("uses the offset in force on that date, both sides of a DST change", () => {
    expect(fromLocalDateTime("2026-07-01", "09:00", "America/New_York")).toBe("2026-07-01T13:00:00.000Z");
    expect(fromLocalDateTime("2026-12-01", "09:00", "America/New_York")).toBe("2026-12-01T14:00:00.000Z");
    expect(fromLocalDateTime("2026-03-08", "03:30", "America/New_York")).toBe("2026-03-08T07:30:00.000Z");
  });
  it("rejects a bad time", () => {
    expect(() => fromLocalDateTime("2026-12-01", "25:00", "Asia/Kolkata")).toThrow(RangeError);
  });
});

describe("month close and undo", () => {
  const s = { monthlySalary: 310000, fixed: [], variable: [], savings: { mode: "percent" as const, value: 0 }, emergencyFund: 0 };
  const spend = (localDate: string, amount: number, countsAgainstPocket = true) => ({ localDate, amount, countsAgainstPocket });
  it("counts the closed days that stayed within that day's allowance", () => {
    // 10,000 a day; the 1st goes over, which lowers the others, and the last day's allowance absorbs the rest
    expect(daysUnderBudget(monthTimeline(s, [spend("2026-12-01", 20000), spend("2026-12-02", 100)], "2026-12-03"))).toBe(2);
  });
  it("shows today's left once one spend is taken away, and only one of two equal spends", () => {
    const spends = [spend("2026-12-31", 7000), spend("2026-12-31", 7000)];
    expect(computeBudget(s, spends, "2026-12-31").remainingToday).toBe(296000);
    expect(computeBudget(s, withoutSpend(spends, spends[0]), "2026-12-31").remainingToday).toBe(303000);
    expect(withoutSpend(spends, spend("2026-12-31", 7000, false))).toEqual(spends);
  });
});
