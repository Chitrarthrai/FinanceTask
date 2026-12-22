import { describe, expect, it } from "vitest";
import { ApiError, unwrap } from "./errors";
import { pocketSpendByCategory, toBudgetSettings, toSpendEntry, toTransaction, type Category, type Transaction, type CategoryKind, type TransactionRow } from "./mappers";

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
  const kinds = new Map<string, CategoryKind>([["rent", "fixed"], ["food", "pocket"]]);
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
      user_id: "u", monthly_salary: 50000.5, fixed_items: [{ name: "Rent", amount: 12000 }],
      variable_items: [{ name: "Food", amount: 3000.1 }], savings_mode: "percent", savings_value: 20,
      emergency_fund: 10000, updated_at: "",
    });
    expect(s.monthlySalary).toBe(5000050);
    expect(s.fixed).toEqual([{ name: "Rent", amount: 1200000 }]);
    expect(s.variable[0]?.amount).toBe(300010);
    expect(s.savings).toEqual({ mode: "percent", value: 20 });
    expect(s.emergencyFund).toBe(1000000);
  });
  it("maps amount-mode savings to minor units", () => {
    const s = toBudgetSettings({
      user_id: "u", monthly_salary: 1, fixed_items: [], variable_items: [], savings_mode: "amount",
      savings_value: 500, emergency_fund: 0, updated_at: "",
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
      [cat("food", "pocket"), cat("rent", "fixed")],
    );
    expect(out.map((c) => [c.name, c.amount, c.limit])).toEqual([["No category", 400, null], ["food", 150, 600000]]);
  });
});
