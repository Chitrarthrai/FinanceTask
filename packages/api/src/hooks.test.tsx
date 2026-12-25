// @vitest-environment jsdom
import { createElement, type ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ApiProvider, untilNextDay, useBudget, useCreateTransaction, useDeleteTransaction, useTransactions } from "./hooks";
import { makeFakeClient } from "./fakeClient";
import type { Transaction } from "./mappers";

const input = {
  type: "expense" as const,
  amount: 5000,
  title: "Lunch",
  categoryId: null,
  occurredAt: "2026-12-05T10:00:00+05:30",
};

function setup(fake: ReturnType<typeof makeFakeClient>) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) =>
    createElement(QueryClientProvider, { client: qc }, createElement(ApiProvider, { client: fake.client, children }));
  return { qc, wrapper };
}

const existing: Transaction = {
  id: "old", type: "expense", amount: 100, title: "Old", categoryId: null,
  occurredAt: "2026-12-01T10:00:00+05:30", localDate: "2026-12-01", source: "manual",
  reviewStatus: "approved", paymentMethod: null, notes: null, receiptPath: null, recurringRuleId: null,
};

describe("optimistic mutations", () => {
  it("rolls the cache back to its exact prior value when the server rejects", async () => {
    const fake = makeFakeClient({ insertError: { message: "violates row-level security", code: "42501" } });
    const { qc, wrapper } = setup(fake);
    qc.setQueryData(["transactions", "2026-12"], [existing]);
    const before = qc.getQueryData(["transactions", "2026-12"]);

    const { result } = renderHook(() => useCreateTransaction(), { wrapper });
    await expect(result.current.mutateAsync(input)).rejects.toMatchObject({ name: "ApiError", code: "42501" });

    expect(qc.getQueryData(["transactions", "2026-12"])).toEqual(before);
  });

  it("shows a temp row optimistically while the request is in flight", async () => {
    const fake = makeFakeClient();
    const { qc, wrapper } = setup(fake);
    qc.setQueryData(["transactions", "2026-12"], [existing]);
    const { result } = renderHook(() => useCreateTransaction(), { wrapper });
    const p = result.current.mutateAsync(input);
    await waitFor(() => {
      const list = qc.getQueryData<Transaction[]>(["transactions", "2026-12"]) ?? [];
      expect(list[0]?.id.startsWith("temp-") || list[0]?.title === "Lunch").toBe(true);
    });
    await p;
  });

  it("invalidates budget and the month on settle", async () => {
    const fake = makeFakeClient();
    const { qc, wrapper } = setup(fake);
    qc.setQueryData(["budget", "2026-12-05"], { stale: false });
    const { result } = renderHook(() => useCreateTransaction(), { wrapper });
    await result.current.mutateAsync(input);
    await waitFor(() => expect(qc.getQueryState(["budget", "2026-12-05"])?.isInvalidated).toBe(true));
  });

  it("delete restores the list when the server fails", async () => {
    const fake = makeFakeClient();
    fake.raw.from.mockImplementation(() => {
      throw new Error("network down");
    });
    const { qc, wrapper } = setup(fake);
    qc.setQueryData(["transactions", "2026-12"], [existing]);
    const { result } = renderHook(() => useDeleteTransaction(), { wrapper });
    await expect(result.current.mutateAsync({ id: "old", month: "2026-12" })).rejects.toThrow("network down");
    expect(qc.getQueryData(["transactions", "2026-12"])).toEqual([existing]);
  });

  it("useTransactions reads the month list", async () => {
    const fake = makeFakeClient();
    const { wrapper } = setup(fake);
    const { result } = renderHook(() => useTransactions("2026-12"), { wrapper });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toEqual([]);
  });

  it("leaves no phantom row when the month was never loaded and the server rejects", async () => {
    const fake = makeFakeClient({ insertError: { message: "violates row-level security", code: "42501" } });
    const { qc, wrapper } = setup(fake);
    const { result } = renderHook(() => useCreateTransaction(), { wrapper });
    await expect(result.current.mutateAsync(input)).rejects.toMatchObject({ name: "ApiError" });
    expect(qc.getQueryData(["transactions", "2026-12"])).toBeUndefined();
  });
});

describe("useBudget", () => {
  const tx = (id: string, amount: number, local_date: string, extra: Record<string, unknown> = {}) => ({
    id, type: "expense", amount, title: id, category_id: null, occurred_at: `${local_date}T12:00:00+05:30`,
    local_date, source: "manual", review_status: "approved", payment_method: null, notes: null,
    receipt_path: null, deleted_at: null, ...extra,
  });
  const tables = () => ({
    profiles: [{ id: "user-1", timezone: "Asia/Kolkata", currency: "INR" }],
    budget_settings: [{
      user_id: "user-1", monthly_salary: 85000,
      fixed_items: [{ name: "Rent", amount: 22000 }, { name: "Maid", amount: 4000 }, { name: "Insurance", amount: 2500 }],
      variable_items: [{ name: "Electricity", amount: 2200 }, { name: "Internet", amount: 1000 }],
      savings_mode: "percent", savings_value: 20, emergency_fund: 50000,
    }],
    budget_versions: [{
      user_id: "user-1", starts_on: "2000-01-01", monthly_salary: 85000, fixed_items: [{ name: "All", amount: 28500 }], variable_items: [{ name: "Bills", amount: 3200 }],
      savings_mode: "percent", savings_value: 20, emergency_fund: 50000, already_spent: 0,
    }],
    categories: [{ id: "rent", kind: "fixed", kind_history: [] }],
    transactions: [
      tx("earlier", 27100, "2026-12-10"),
      tx("today", 420, "2026-12-21"),
      tx("rent", 22000, "2026-12-01", { category_id: "rent" }),
      tx("deleted", 999, "2026-12-21", { deleted_at: "2026-12-21T13:00:00Z" }),
      tx("pending", 999, "2026-12-21", { review_status: "pending" }),
      tx("november", 999, "2026-11-30"),
    ],
  });

  it("computes the brief's sample day: 416.36 left on 21 Dec 2026", async () => {
    const { wrapper } = setup(makeFakeClient({ tables: tables() }));
    const { result } = renderHook(() => useBudget("2026-12-21"), { wrapper });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toMatchObject({ remainingToday: 41636, daysRemaining: 11, currency: "INR" });
  });

  it("a budget saved today counts from tomorrow; the form still gets the newest one", async () => {
    const t = tables();
    t.budget_settings[0]!.monthly_salary = 90000;
    t.budget_versions.push({ ...t.budget_versions[0]!, starts_on: "2026-12-22", monthly_salary: 90000 });
    const { wrapper } = setup(makeFakeClient({ tables: t }));
    const { result } = renderHook(() => useBudget("2026-12-21"), { wrapper });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toMatchObject({ remainingToday: 41636, tomorrowAllowance: 127800, settings: { monthlySalary: 9000000 } });
  });

  it("fails with ApiError when signed out", async () => {
    const { wrapper } = setup(makeFakeClient({ userId: null }));
    const { result } = renderHook(() => useBudget("2026-12-21"), { wrapper });
    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(result.current.error).toMatchObject({ name: "ApiError", status: 401 });
  });
});

describe("untilNextDay", () => {
  const data = { today: "2026-12-24", timezone: "Asia/Kolkata" };
  it("waits until just after midnight in the profile's time zone", () => {
    expect(untilNextDay(data, new Date("2026-12-24T18:28:00Z"))).toBe(121_000); // 23:58 in India
  });
  it("tries every minute while the day shown is already over", () => {
    expect(untilNextDay(data, new Date("2026-12-24T18:31:00Z"))).toBe(60_000);
  });
});
