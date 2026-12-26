import type { Category, Transaction } from "@financetask/api";
import { budgetOn, planTimeline, type BudgetVersion } from "@financetask/core";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { PrefsProvider } from "../lib/prefs";
import { RowDraftsProvider } from "../lib/rowDrafts";
import { UndoProvider } from "../lib/undo";
import { Categories } from "./Categories";

const api = vi.hoisted(() => ({ useBudget: vi.fn(), useProfile: vi.fn(), useTransactions: vi.fn(), useCategories: vi.fn(), useSaveCategory: vi.fn(), useDeleteCategory: vi.fn(), useCategoryCount: vi.fn(), useWaiting: vi.fn(() => ({ data: [] })), useApiClient: vi.fn(() => ({ auth: {} })) }));
vi.mock("@financetask/api", async (original) => ({ ...(await original<object>()), ...api }));

const ok = (data: unknown) => ({ data, isError: false, error: null, refetch: vi.fn() });
const mutation = (mutateAsync = vi.fn(async () => undefined as unknown)) => ({ mutateAsync, reset: vi.fn(), isPending: false, isError: false, error: null });
const cat = (id: string, name: string, kind: Category["kind"], monthlyLimit: number | null = null): Category => ({ id, name, kind, color: "#F97316", icon: null, monthlyLimit });
const cats = [cat("rent", "Rent", "fixed"), cat("food", "Food", "pocket", 600000), cat("fun", "Fun", "pocket", 100000), cat("other", "Other", "pocket"), cat("pay", "Salary", "income")];
const tx = (id: string, categoryId: string | null, amount: number, type: "expense" | "income" = "expense") => ({ id, type, amount, title: id, categoryId, localDate: "2026-12-05", occurredAt: "2026-12-05T06:00:00Z", reviewStatus: "approved" }) as Transaction;
const txs = [tx("a", "rent", 2200000), tx("b", "food", 516000), tx("c", "fun", 120000), tx("d", null, 10000), tx("e", "pay", 8500000, "income")];
const settings = { monthlySalary: 8500000, fixed: [{ name: "Rent", amount: 2200000 }], variable: [], savings: { mode: "percent" as const, value: 20 }, emergencyFund: 0 };
const plan: BudgetVersion[] = [{ startsOn: "2026-01-01", settings, alreadySpent: 0 }];
const today = "2026-12-21";
const spends = txs.filter((t) => t.type === "expense").map((t) => ({ amount: t.amount, localDate: t.localDate, countsAgainstPocket: t.categoryId !== "rent" }));
const budget = { ...budgetOn(plan, spends, today), currency: "INR", timezone: "Asia/Kolkata", today, timeline: planTimeline(plan, spends, today), settings, plan, spends };

const show = (at = "/categories") => render(<QueryClientProvider client={new QueryClient()}><PrefsProvider><RowDraftsProvider><UndoProvider><MemoryRouter initialEntries={[at]}><Categories /></MemoryRouter></UndoProvider></RowDraftsProvider></PrefsProvider></QueryClientProvider>);
beforeEach(() => {
  window.matchMedia = ((q: string) => ({ matches: q.includes("min-width"), addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia;
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute("open", ""); };
  api.useBudget.mockReturnValue(ok(budget));
  api.useProfile.mockReturnValue(ok({ isDemo: false }));
  api.useTransactions.mockReturnValue(ok(txs));
  api.useCategories.mockReturnValue(ok(cats));
  api.useCategoryCount.mockReturnValue(ok(3));
  api.useSaveCategory.mockReturnValue(mutation());
  api.useDeleteCategory.mockReturnValue(mutation());
});
afterEach(() => { cleanup(); localStorage.clear(); });
const region = (name: string) => screen.getByRole("region", { name });
const edit = (name: string) => fireEvent.click(within(screen.getByRole("region", { name: name === "Rent" ? "Fixed" : name === "Salary" ? "Income" : "Pocket" })).getByRole("button", { name: `Edit ${name}` }));

it("shows each group with what is used, and what has no category", () => {
  show();
  expect(within(region("Fixed")).getByText(/paid 5 Dec/)).toBeTruthy();
  const pocket = region("Pocket");
  expect(within(pocket).getByText("86%")).toBeTruthy();
  expect(within(pocket).getByText("120%").textContent).toContain("over its limit");
  expect(within(pocket).getByText("No category")).toBeTruthy();
  // The heading's total is the rows' total: 5,160 + 1,200 + 100
  expect(within(pocket).getByRole("heading").textContent).toContain("₹6,460");
});
it("adds a category; a name that is taken points to the one that has it", async () => {
  const save = mutation(vi.fn(async () => cat("pets", "Pets", "pocket")));
  api.useSaveCategory.mockReturnValue(save);
  show();
  fireEvent.click(screen.getByRole("button", { name: "+ New category" }));
  const form = screen.getByRole("complementary", { name: "New category" });
  fireEvent.change(within(form).getByLabelText("Name"), { target: { value: "food " } });
  expect(within(form).getByRole("alert").textContent).toContain("You already have “Food”");
  fireEvent.click(within(form).getByRole("button", { name: "Add category" }));
  expect(save.mutateAsync).not.toHaveBeenCalled();
  fireEvent.change(within(form).getByLabelText("Name"), { target: { value: "Pets" } });
  fireEvent.click(within(form).getByRole("radio", { name: "Paw" }));
  fireEvent.click(within(form).getByRole("radio", { name: "Fuji" }));
  fireEvent.change(within(form).getByLabelText(/Monthly limit/), { target: { value: "1500" } });
  fireEvent.click(within(form).getByRole("button", { name: "Add category" }));
  expect(save.mutateAsync).toHaveBeenCalledWith({ id: undefined, input: { name: "Pets", kind: "pocket", color: "#A855F7", icon: "paw-print", monthlyLimit: 150000 } });
  expect(await screen.findByText(/Added “Pets”/)).toBeTruthy();
});
it("says what a new group does to tomorrow before saving", () => {
  show();
  edit("Food");
  const form = screen.getByRole("complementary", { name: "Edit Food" });
  fireEvent.click(within(form).getByRole("radio", { name: "Variable" }));
  // Pool 46,000 (85,000 less 20% and rent). 11 days left from the 21st, 10 from the 22nd: 39,540 / 10, then with Food's 5,160 back.
  expect(within(form).getByText("₹3,954.00")).toBeTruthy();
  expect(within(form).getByText("₹4,470.00")).toBeTruthy();
  expect(within(form).getByText("unchanged")).toBeTruthy();
});
it("warns about a limit already passed, and keeps an unsaved edit when the panel closes", () => {
  show();
  edit("Food");
  fireEvent.change(screen.getByLabelText(/Monthly limit/), { target: { value: "5000" } });
  expect(screen.getByText(/less than the/).textContent).toContain("₹5,160.00");
  fireEvent.click(screen.getByRole("button", { name: "Close" }));
  expect(within(region("Pocket")).getByText(/not saved/)).toBeTruthy();
  edit("Food");
  expect((screen.getByLabelText(/Monthly limit/) as HTMLInputElement).value).toBe("5000");
  fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
  expect(within(region("Pocket")).queryByText(/not saved/)).toBeNull();
});
it("a bill's amount comes from the budget, so there is no limit to set", () => {
  show();
  edit("Rent");
  expect(screen.queryByLabelText(/Monthly limit/)).toBeNull();
  expect(screen.getByText(/Your budget holds back/).textContent).toContain("₹22,000.00");
});
it("delete asks where the transactions go, and only offers the same side", async () => {
  const remove = mutation(vi.fn(async () => 3));
  api.useDeleteCategory.mockReturnValue(remove);
  show();
  edit("Fun");
  fireEvent.click(screen.getByRole("button", { name: "Delete" }));
  const dialog = screen.getByRole("alertdialog");
  expect(dialog.textContent).toContain("It has 3 transactions (1 in December, ₹1,200.00)");
  const to = within(dialog).getByLabelText("Move transactions to") as HTMLSelectElement;
  expect([...to.options].map((o) => o.text)).toEqual(["Rent", "Food", "Other"]);
  expect(to.value).toBe("other");
  fireEvent.click(within(dialog).getByRole("button", { name: "Move & delete" }));
  expect(remove.mutateAsync).toHaveBeenCalledWith({ id: "fun", then: { moveTo: "other" } });
  await waitFor(() => expect(screen.getByText(/Its 3 transactions are in Other now/)).toBeTruthy());
});
it("deleting the transactions too has to be chosen", () => {
  const remove = mutation(vi.fn(async () => 3));
  api.useDeleteCategory.mockReturnValue(remove);
  show();
  edit("Fun");
  fireEvent.click(screen.getByRole("button", { name: "Delete" }));
  fireEvent.click(screen.getByRole("radio", { name: /Delete all 3 too/ }));
  fireEvent.click(screen.getByRole("button", { name: "Delete everything" }));
  expect(remove.mutateAsync).toHaveBeenCalledWith({ id: "fun", then: { deleteTransactions: true } });
});
it("says before saving that a category in use can't turn into income", () => {
  show();
  edit("Food");
  fireEvent.click(screen.getByRole("radio", { name: "Income" }));
  expect(screen.getAllByRole("alert").map((a) => a.textContent).join()).toContain("Food has 3 transactions, so it can't change between spending and income");
  expect(screen.queryByText(/moves from/)).toBeNull();
  expect((screen.getByRole("button", { name: "Save changes" }) as HTMLButtonElement).disabled).toBe(true);
});
it("a group that changes tomorrow says so today", () => {
  api.useCategories.mockReturnValue(ok(cats.map((c) => (c.id === "fun" ? { ...c, kind: "variable", kindHistory: [{ kind: "pocket", until: today }] } : c))));
  show();
  expect(region("Pocket").textContent).toContain("Variable from tomorrow");
});
