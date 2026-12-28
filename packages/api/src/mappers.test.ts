import { describe, expect, it } from "vitest";
import { ApiError, unwrap } from "./errors";
import { kindOn, lineCategory, plannedCosts, categoryUse, pocketSpendByCategory, toBudgetSettings, toSpendEntry, toTransaction, type Category, type Transaction, type CategoryKind, type TransactionRow } from "./mappers";

describe("unwrap", () => {
  it("throws ApiError carrying the PostgREST code", () => {
    try {
      unwrap({ data: null, error: { message: "new row violates row-level security", code: "42501" } });
      expect.unreachable();
    } catch (e) {
      expect(e).toBeInstanceOf(ApiError);
      expect((e as ApiError).code).toBe("42501");
    }
  });
  it("returns data when there is no error", () => {
    expect(unwrap({ data: [1], error: null })).toEqual([1]);
  });
});

describe("toSpendEntry", () => {
  const kinds = new Map<string, { kind: CategoryKind }>([["rent", { kind: "fixed" }], ["food", { kind: "pocket" }]]);
  const base = { amount: 100, localDate: "2026-12-01", type: "expense" as const };
  it("fixed expense does not count against pocket", () => {
    expect(toSpendEntry({ ...base, categoryId: "rent" }, kinds).countsAgainstPocket).toBe(false);
  });
  it("null category counts", () => {
    expect(toSpendEntry({ ...base, categoryId: null }, kinds).countsAgainstPocket).toBe(true);
  });
  it("pocket expense counts; income does not", () => {
    expect(toSpendEntry({ ...base, categoryId: "food" }, kinds).countsAgainstPocket).toBe(true);
    expect(toSpendEntry({ ...base, type: "income", categoryId: null }, kinds).countsAgainstPocket).toBe(false);
  });
});

describe("a category that changed group", () => {
  const cat = { kind: "pocket" as const, kindHistory: [{ kind: "fixed" as const, until: "2026-12-10" }, { kind: "variable" as const, until: "2026-12-20" }] };
  it("counts in the group it was in on that day", () => {
    expect(["2026-12-10", "2026-12-11", "2026-12-20", "2026-12-21"].map((d) => kindOn(cat, d))).toEqual(["fixed", "variable", "variable", "pocket"]);
  });
  it("a spend remembers how it counted before", () => {
    expect(toSpendEntry({ type: "expense", amount: 1, localDate: "2026-12-01", categoryId: "c" }, new Map([["c", cat]]))).toEqual({
      amount: 1, localDate: "2026-12-01", countsAgainstPocket: true, countedBefore: [{ until: "2026-12-10", counts: false }, { until: "2026-12-20", counts: false }],
    });
  });
});

describe("lineCategory", () => {
  const cat = (id: string, name: string, kind: CategoryKind): Category => ({ id, name, kind, color: null, icon: null, monthlyLimit: null });
  const cats = [cat("1", "rent", "fixed"), cat("2", "Bills", "pocket"), cat("3", "Power", "variable")];
  it("goes by the link, then by the same name, never by a pocket-money category", () => {
    expect(lineCategory({ name: "Rent ", amount: 1 }, cats)?.id).toBe("1");
    expect(lineCategory({ name: "Flat", amount: 1, categoryId: "1" }, cats)?.id).toBe("1");
    expect(lineCategory({ name: "Bills", amount: 1 }, cats)).toBeUndefined();
    expect(lineCategory({ name: "Gas", amount: 1 }, cats)).toBeUndefined();
  });
});

describe("row mappers", () => {
  const row: TransactionRow = {
    id: "a", user_id: "u", category_id: null, type: "expense", amount: 1.1, title: "t", notes: null,
    payment_method: null, occurred_at: "2026-12-01T00:30:00+05:30", local_date: "2026-12-01",
    source: "manual", review_status: "approved", raw_text: null, receipt_path: null,
    recurring_rule_id: null, deleted_at: null, created_at: "", updated_at: "",
  };
  it("converts rupees to paise without float error", () => {
    expect(toTransaction({ ...row, amount: 0.29 }).amount).toBe(29);
    expect(toTransaction({ ...row, amount: 1234.56 }).amount).toBe(123456);
  });
  it("converts budget settings, jsonb amounts included", () => {
    const s = toBudgetSettings({
      user_id: "u", monthly_salary: 50000.5, fixed_items: [{ name: "Rent", amount: 12000, due_day: 1, category_id: "r" }, { name: "Insurance", amount: 200, yearly: 2400, due_day: 23, due_month: 12 }],
      variable_items: [{ name: "Food", amount: 3000.1 }], savings_mode: "percent", savings_value: 20,
      emergency_fund: 10000, updated_at: "", salary_day: 5, already_spent: 0,
    });
    expect(s.monthlySalary).toBe(5000050);
    expect(s.fixed).toEqual([{ name: "Rent", amount: 1200000, dueDay: 1, categoryId: "r" }, { name: "Insurance", amount: 20000, yearly: 240000, dueDay: 23, dueMonth: 12 }]);
    expect(s.salaryDay).toBe(5);
    expect(s.variable[0]?.amount).toBe(300010);
    expect(s.savings).toEqual({ mode: "percent", value: 20 });
    expect(s.emergencyFund).toBe(1000000);
  });
  it("maps amount-mode savings to minor units", () => {
    const s = toBudgetSettings({
      user_id: "u", monthly_salary: 1, fixed_items: [], variable_items: [], savings_mode: "amount",
      savings_value: 500, emergency_fund: 0, updated_at: "", salary_day: 1, already_spent: 0,
    });
    expect(s.savings).toEqual({ mode: "amount", value: 50000 });
  });
});

describe("pocketSpendByCategory", () => {
  const cat = (id: string, kind: CategoryKind): Category => ({ id, name: id, kind, color: null, icon: null, monthlyLimit: 600000 });
  const tx = (categoryId: string | null, amount: number, over: Partial<Transaction> = {}): Transaction => ({
    id: "x", type: "expense", amount, title: "t", categoryId, occurredAt: "", localDate: "2026-12-01", source: "manual",
    reviewStatus: "approved", paymentMethod: null, notes: null, receiptPath: null, recurringRuleId: null, ...over,
  });
  it("sums pocket spend, largest first, leaving out fixed costs, income and pending rows", () => {
    const out = pocketSpendByCategory(
      [tx("food", 100), tx("food", 50), tx(null, 400), tx("rent", 9999), tx("food", 77, { type: "income" }), tx("food", 88, { reviewStatus: "pending" })],
      [cat("food", "pocket"), cat("rent", "fixed")], "2026-12-21",
    );
    expect(out.map((c) => [c.name, c.amount, c.limit])).toEqual([["No category", 400, null], ["food", 150, 600000]]);
  });
});
it("a yearly cost is planned in full in the month it is paid, in the total as in its row", () => {
  const line = { name: "Insurance", amount: 100000, yearly: 1200000, categoryId: "ins" }, cats = [{ id: "ins", name: "Insurance", kind: "fixed", kindHistory: [], monthlyLimit: null }] as unknown as Category[];
  const paid = [{ type: "expense", reviewStatus: "approved", categoryId: "ins", amount: 1200000, localDate: "2026-12-05" }] as unknown as Transaction[];
  const total = (list: Transaction[]) => plannedCosts([line], categoryUse(cats, list, { fixed: [line], variable: [] }, "2026-12-27"));
  expect([total([]), total(paid)]).toEqual([100000, 1200000]);
});
