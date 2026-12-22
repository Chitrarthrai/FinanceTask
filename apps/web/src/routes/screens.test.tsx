import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { computeBudget, greeting, groupByDay, monthTimeline, parseAmount, timeOfDay, type BudgetSettings, type SpendEntry } from "@financetask/core";
import type { Transaction } from "@financetask/api";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Home } from "./Home";
import { parseBudget } from "./Settings";
import { Transactions } from "./Transactions";
import { toCsv } from "../lib/csv";

const api = vi.hoisted(() => ({
  useBudget: vi.fn(), useProfile: vi.fn(), useTransactions: vi.fn(), useCategories: vi.fn(), useOpenTasks: vi.fn(),
  useCompleteTask: vi.fn(), useCreateTransaction: vi.fn(), useUpdateTransaction: vi.fn(), useDeleteTransaction: vi.fn(), useRestoreTransaction: vi.fn(),
  useUploadReceipt: vi.fn(), useRepeatMonthly: vi.fn(), useApiClient: vi.fn(() => ({})),
}));
vi.mock("@financetask/api", async (original) => ({ ...(await original<object>()), ...api }));

const settings: BudgetSettings = {
  monthlySalary: 8500000, fixed: [{ name: "Rent", amount: 2850000 }], variable: [{ name: "Power", amount: 320000 }],
  savings: { mode: "percent", value: 20 }, emergencyFund: 5000000,
};
const spends: SpendEntry[] = [
  { amount: 2710000, localDate: "2026-12-10", countsAgainstPocket: true },
  { amount: 42000, localDate: "2026-12-21", countsAgainstPocket: true },
];
const budgetData = (s = settings) => ({
  ...computeBudget(s, spends, "2026-12-21"), currency: "INR", timezone: "Asia/Kolkata", today: "2026-12-21",
  timeline: monthTimeline(s, spends, "2026-12-21"), settings: s, spends,
});
const tx = (over: Partial<Transaction>): Transaction => ({
  id: "t1", type: "expense", amount: 7000, title: "Chai & samosa", categoryId: "food", occurredAt: "2026-12-21T05:50:00Z", localDate: "2026-12-21",
  source: "manual", reviewStatus: "approved", paymentMethod: "Cash", notes: null, receiptPath: null, ...over,
});
const ok = (data: unknown) => ({ isSuccess: true, isError: false, data, error: null, refetch: vi.fn() });
const mutation = (mutateAsync = vi.fn(async () => undefined as unknown)) => ({ mutateAsync, mutate: vi.fn(), reset: vi.fn(), isPending: false, isError: false, error: null });

beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute("open", ""); };
  api.useBudget.mockReturnValue(ok(budgetData()));
  api.useProfile.mockReturnValue(ok({ fullName: "Aarav Shah", timezone: "Asia/Kolkata", currency: "INR", isDemo: true }));
  api.useTransactions.mockReturnValue(ok([tx({}), tx({ id: "t2", title: "Uber", amount: 35000, categoryId: null }), tx({ id: "t3", title: "Salary", type: "income", amount: 8500000, categoryId: "pay", localDate: "2026-12-01" })]));
  api.useCategories.mockReturnValue(ok([
    { id: "food", name: "Food", kind: "pocket", color: "#F97316", icon: null, monthlyLimit: 8000 },
    { id: "pay", name: "Salary", kind: "income", color: "#10B981", icon: null, monthlyLimit: null },
  ]));
  api.useOpenTasks.mockReturnValue(ok([{ id: "k", title: "Pay electricity bill", status: "todo", priority: "high", dueAt: "2026-12-21T12:30:00Z" }]));
  for (const h of [api.useCompleteTask, api.useCreateTransaction, api.useUpdateTransaction, api.useDeleteTransaction, api.useRestoreTransaction, api.useUploadReceipt, api.useRepeatMonthly]) h.mockReturnValue(mutation());
});
afterEach(cleanup);
const show = (ui: React.ReactElement) => render(<MemoryRouter>{ui}</MemoryRouter>);

describe("Home", () => {
  it("shows today's allowance, what tomorrow gets, and the near-limit category", () => {
    show(<Home />);
    expect(screen.getByTestId("hero-remaining").textContent).toBe("₹416.36");
    expect(screen.getByText("↗ Stop here and tomorrow rises to ₹878")).toBeTruthy();
    expect(screen.getByText(/88% of ₹80 · near limit/)).toBeTruthy();
    expect(screen.getByText("Today · 6:00 PM")).toBeTruthy();
  });
  it("arrow keys on the timeline look back, and the hero follows", () => {
    show(<Home />);
    const slider = screen.getByRole("slider");
    fireEvent.keyDown(slider, { key: "ArrowLeft" });
    expect(slider.getAttribute("aria-valuetext")).toContain("20 Dec: spent ₹0");
    expect(screen.getByText(/that day · 20 Dec/)).toBeTruthy();
    fireEvent.keyDown(slider, { key: "End" });
    fireEvent.keyDown(slider, { key: "ArrowRight" });
    expect(slider.getAttribute("aria-valuenow")).toBe("21");
  });
  it("asks an unconfigured user to finish setup, with no fake amount", () => {
    api.useBudget.mockReturnValue(ok(budgetData({ ...settings, monthlySalary: 0 })));
    show(<Home />);
    expect(screen.getByRole("link", { name: "Finish setup" })).toBeTruthy();
    expect(screen.getByTestId("hero-remaining").textContent).toBe("₹—");
  });
  it("shows an error with a retry, never a number", () => {
    api.useBudget.mockReturnValue({ isSuccess: false, isError: true, data: undefined, error: new Error("network down"), refetch: vi.fn() });
    show(<Home />);
    expect(screen.getByRole("alert").textContent).toContain("network down");
    expect(screen.queryByTestId("hero-remaining")).toBeNull();
  });
});

describe("Transactions", () => {
  it("filters by search text and says so when nothing matches", () => {
    show(<Transactions />);
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "uber" } });
    expect(screen.queryByText("Chai & samosa")).toBeNull();
    expect(screen.getByText("Uber")).toBeTruthy();
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "zzz" } });
    fireEvent.click(screen.getByRole("button", { name: "Clear filters" }));
    expect(screen.getByText("Chai & samosa")).toBeTruthy();
  });
  it("deletes from the panel, then Undo restores the same row", async () => {
    const remove = mutation(), restore = mutation();
    api.useDeleteTransaction.mockReturnValue(remove);
    api.useRestoreTransaction.mockReturnValue(restore);
    show(<Transactions />);
    fireEvent.click(screen.getByRole("button", { name: /Chai & samosa/ }));
    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    fireEvent.click(await screen.findByRole("button", { name: "Undo" }));
    expect(remove.mutateAsync).toHaveBeenCalledWith({ id: "t1", month: "2026-12" });
    await waitFor(() => expect(restore.mutateAsync).toHaveBeenCalledWith("t1"));
  });
  it("adds an expense in paise, and stays open with the text kept when the server refuses", async () => {
    const create = mutation(vi.fn(async () => { throw new Error("offline"); }));
    api.useCreateTransaction.mockReturnValue(create);
    show(<Transactions />);
    fireEvent.click(screen.getAllByRole("button", { name: "Add transaction" })[0]);
    const panel = within(screen.getByRole("dialog"));
    fireEvent.click(panel.getByRole("button", { name: "Add expense" }));
    expect(panel.getByText(/Enter an amount above 0/)).toBeTruthy();
    expect(create.mutateAsync).not.toHaveBeenCalled();
    fireEvent.change(panel.getByLabelText(/Amount/), { target: { value: "1,250.50" } });
    fireEvent.change(panel.getByLabelText("Title"), { target: { value: "Shoes" } });
    fireEvent.click(panel.getByRole("button", { name: "Add expense" }));
    await waitFor(() => expect(create.mutateAsync).toHaveBeenCalledWith(expect.objectContaining({ amount: 125050, title: "Shoes", type: "expense" })));
    expect((panel.getByLabelText("Title") as HTMLInputElement).value).toBe("Shoes");
  });
});

describe("Desktop", () => {
  beforeEach(() => { window.matchMedia = ((q: string) => ({ matches: q.includes("min-width"), addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia; });
  afterEach(() => { delete (window as Partial<Window>).matchMedia; });

  it("shows one table, and opening a row fills the panel beside it", () => {
    show(<Transactions />);
    expect(screen.getAllByRole("columnheader").map((h) => h.textContent).slice(0, 5)).toEqual(["Title", "Category", "Source", "Paid with", "Amount"]);
    fireEvent.click(screen.getByRole("button", { name: "Uber" }));
    expect((screen.getByLabelText("Title") as HTMLInputElement).value).toBe("Uber");
    expect(screen.queryByRole("dialog")).toBeNull();
  });
  it("⌘K reads “spent 250 on zomato” into the form without saving", () => {
    const create = mutation();
    api.useCreateTransaction.mockReturnValue(create);
    show(<Transactions />);
    fireEvent.keyDown(window, { key: "k", ctrlKey: true });
    const bar = screen.getByRole("combobox", { name: "Ask or do anything" });
    expect(document.activeElement).toBe(bar);
    fireEvent.change(bar, { target: { value: "spent 250 on zomato" } });
    fireEvent.keyDown(bar, { key: "Enter" });
    expect((screen.getByLabelText(/^Amount/) as HTMLInputElement).value).toBe("250.00");
    expect((screen.getByLabelText("Title") as HTMLInputElement).value).toBe("Zomato");
    expect(create.mutateAsync).not.toHaveBeenCalled();
  });
  it("a failed monthly repeat can be retried without adding the expense twice", async () => {
    const create = mutation(), repeat = mutation(vi.fn().mockRejectedValueOnce(new Error("x")).mockResolvedValue(undefined));
    api.useCreateTransaction.mockReturnValue(create);
    api.useRepeatMonthly.mockReturnValue(repeat);
    show(<Transactions />);
    fireEvent.change(screen.getByLabelText(/^Amount/), { target: { value: "10" } });
    fireEvent.change(screen.getByLabelText("Title"), { target: { value: "Rent" } });
    fireEvent.click(screen.getByRole("switch", { name: "Repeat monthly" }));
    fireEvent.click(screen.getByRole("button", { name: "Add expense" }));
    await waitFor(() => expect(repeat.mutateAsync).toHaveBeenCalledTimes(1));
    fireEvent.click(screen.getByRole("button", { name: "Add expense" }));
    await waitFor(() => expect(repeat.mutateAsync).toHaveBeenCalledTimes(2));
    expect(create.mutateAsync).toHaveBeenCalledTimes(1);
  });
});

describe("helpers", () => {
  it("toCsv quotes cells and defuses formulas, but leaves numbers alone", () => {
    expect(toCsv([{ a: '=1+1', b: 'say "hi"', c: -5, d: null }])).toBe('"a","b","c","d"\r\n"\'=1+1","say ""hi""","-5",""');
  });
  it("parseAmount takes only positive amounts with up to 2 decimals", () => {
    expect(["250", "1,250.50", "0.01"].map(parseAmount)).toEqual([25000, 125050, 1]);
    expect(["", "0", "-5", "1.234", "abc", "1e5"].map(parseAmount)).toEqual([null, null, null, null, null, null]);
  });
  it("groupByDay leaves rows awaiting review out of the total", () => {
    expect(groupByDay([tx({}), tx({ id: "p", amount: 999, reviewStatus: "pending" })])).toMatchObject([{ total: -7000, items: [{}, {}] }]);
  });
  it("parseBudget names the field that is wrong", () => {
    const f = { salary: "85,000", fixed: [{ key: 1, name: "Rent", amount: "x" }], variable: [], mode: "percent" as const, savings: "20", emergency: "" };
    expect(() => parseBudget(f)).toThrow(/^Rent:/);
    expect(parseBudget({ ...f, fixed: [{ key: 1, name: "", amount: "" }] })).toMatchObject({ monthlySalary: 8500000, fixed: [], emergencyFund: 0 });
    expect(() => parseBudget({ ...f, fixed: [], savings: "120" })).toThrow(/0 to 100/);
  });
  it("greets by the profile's clock and tints the aurora by the hour", () => {
    expect(greeting(new Date("2026-12-21T13:00:00Z"), "Asia/Kolkata")).toBe("Good evening");
    expect([4, 6, 12, 18, 22].map(timeOfDay)).toEqual(["night", "dawn", "day", "dusk", "night"]);
  });
});
