import { describe, expect, it, vi } from "vitest";
import type { ApiClient } from "../client";
import { categoryUse, type Category, type Transaction } from "../mappers";
import { createCategory, deleteCategory } from "./categories";

const input = { name: "  Pets ", kind: "pocket" as const, color: "#A855F7", icon: "paw-print", monthlyLimit: 150050 };

describe("saving a category", () => {
  const client = (res: object) => { const insert = vi.fn(() => ({ select: () => ({ single: async () => res }) })); return { insert, client: { from: () => ({ insert }) } as unknown as ApiClient }; };
  it("sends rupees and a trimmed name", async () => {
    const f = client({ data: { id: "c", name: "Pets", kind: "pocket", kind_history: [], color: "#A855F7", icon: "paw-print", monthly_limit: 1500.5 }, error: null });
    expect((await createCategory(f.client, "u", input)).monthlyLimit).toBe(150050);
    expect(f.insert).toHaveBeenCalledWith({ name: "Pets", kind: "pocket", color: "#A855F7", icon: "paw-print", monthly_limit: 1500.5, user_id: "u" });
  });
  it("says in plain words that the name is taken", async () => {
    const f = client({ data: null, error: { message: "duplicate key value", code: "23505" }, status: 409 });
    await expect(createCategory(f.client, "u", input)).rejects.toMatchObject({ message: "You already have a category with that name.", plain: true });
  });
});

describe("deleteCategory", () => {
  it("tells the server where the transactions go, and explains a refusal", async () => {
    const rpc = vi.fn(async (): Promise<object> => ({ data: 6, error: null }));
    const client = { rpc } as unknown as ApiClient;
    expect(await deleteCategory(client, "a", { moveTo: "b" })).toBe(6);
    await deleteCategory(client, "a", { deleteTransactions: true });
    await deleteCategory(client, "a", "empty");
    expect(rpc.mock.calls).toEqual([["delete_category", { p_category: "a", p_move_to: "b" }], ["delete_category", { p_category: "a", p_delete_transactions: true }], ["delete_category", { p_category: "a" }]]);
    rpc.mockResolvedValue({ data: null, error: { message: "category_has_transactions", code: "23514" }, status: 400 });
    await expect(deleteCategory(client, "a", "empty")).rejects.toThrow("Choose where they should go");
  });
});

describe("categoryUse", () => {
  const cat = (id: string, kind: Category["kind"], over: Partial<Category> = {}): Category => ({ id, name: id, kind, color: null, icon: null, monthlyLimit: null, ...over });
  const tx = (categoryId: string | null, amount: number, over: Partial<Transaction> = {}) => ({ categoryId, amount, type: "expense", reviewStatus: "approved", localDate: "2026-12-05", ...over }) as Transaction;
  const use = (cats: Category[], txs: Transaction[], budget: Parameters<typeof categoryUse>[2] = { fixed: [], variable: [] }, day = "2026-12-21") => categoryUse(cats, txs, budget, day);
  it("adds up what counts, against the limit", () => {
    const [food] = use([cat("Food", "pocket", { monthlyLimit: 5000 })], [tx("Food", 1000), tx("Food", 500), tx("Food", 900, { reviewStatus: "pending" }), tx("Food", 300, { type: "income" }), tx(null, 70)]);
    expect(food).toMatchObject({ spent: 1500, count: 2, planned: 5000 });
  });
  it("a bill is measured against the budget, not a limit; income counts what came in", () => {
    const [rent, salary] = use([cat("Rent", "fixed", { monthlyLimit: 1 }), cat("Salary", "income")], [tx("Rent", 22000), tx("Salary", 85000, { type: "income" })], { fixed: [{ name: "rent", amount: 22000 }], variable: [] });
    expect(rent).toMatchObject({ spent: 22000, planned: 22000 });
    expect(salary).toMatchObject({ spent: 85000, planned: null });
  });
  it("a yearly cost is its monthly share until it is paid", () => {
    const budget = { fixed: [{ name: "Insurance", amount: 1000, yearly: 12000 }], variable: [] };
    expect(use([cat("Insurance", "fixed")], [], budget)[0].planned).toBe(1000);
    expect(use([cat("Insurance", "fixed")], [tx("Insurance", 12000)], budget)[0].planned).toBe(12000);
  });
  it("a past month keeps the group it had then", () => {
    const c = cat("Gym", "variable", { kindHistory: [{ kind: "pocket", until: "2026-12-10" }], monthlyLimit: 900 });
    expect(use([c], [], undefined, "2026-11-30")[0]).toMatchObject({ kind: "pocket", planned: 900 });
    expect(use([c], [])[0].kind).toBe("variable");
  });
});
