import type { Category, Transaction } from "@financetask/api";
import { budgetOn, planTimeline, type BudgetSettings } from "@financetask/core";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { anyUnsaved } from "../lib/useLeaveWarning";
import { PrefsProvider } from "../lib/prefs";
import { Analytics } from "./Analytics";
import { Reports } from "./Reports";

const api = vi.hoisted(() => ({ useBudget: vi.fn(), useProfile: vi.fn(), useCategories: vi.fn(), useTransactions: vi.fn(), useYear: vi.fn(), useFirstLogged: vi.fn(), useMonthNote: vi.fn(), useSaveMonthNote: vi.fn(), useWaiting: vi.fn(() => ({ data: [] })), useApiClient: vi.fn(() => ({ auth: {} })) }));
vi.mock("@financetask/api", async (original) => ({ ...(await original<object>()), ...api }));
vi.mock("../ui/Shell", () => ({ Shell: ({ children }: { children: React.ReactNode }) => children }));

const ok = (data: unknown) => ({ data, isError: false, isSuccess: true, error: null, refetch: vi.fn() });
const category = (id: string, name: string, kind: Category["kind"], monthlyLimit: number | null = null) => ({ id, name, kind, monthlyLimit, color: null, icon: null }) as unknown as Category;
const categories = [category("food", "Food", "pocket", 600000), category("fun", "Fun", "pocket"), category("rent", "Rent", "fixed"), category("pay", "Salary", "income")];
let n = 0;
const tx = (localDate: string, amount: number, categoryId: string, title = "x") => ({ id: String(n++), localDate, occurredAt: `${localDate}T05:00:00Z`, amount, categoryId, title, type: categoryId === "pay" ? "income" : "expense", reviewStatus: "approved", source: "manual" }) as unknown as Transaction;
const list = [
  tx("2026-10-01", 8500000, "pay"), tx("2026-10-02", 2200000, "rent"), tx("2026-10-05", 6000000, "fun"),
  tx("2026-11-01", 8500000, "pay"), tx("2026-11-02", 2200000, "rent"), tx("2026-11-03", 200000, "food"), tx("2026-11-30", 900000, "food"), tx("2026-11-10", 300000, "fun"),
  tx("2026-12-01", 8500000, "pay"), tx("2026-12-01", 2200000, "rent"), tx("2026-12-02", 200000, "food", "Swiggy · lunch"), tx("2026-12-04", 200000, "food", "Swiggy · dinner"), tx("2026-12-05", 100000, "fun"), tx("2026-12-09", 100000, "food", "Shop"),
];
const settings: BudgetSettings = { monthlySalary: 8500000, fixed: [{ name: "Rent", amount: 2200000 }], variable: [], savings: { mode: "percent", value: 20 }, emergencyFund: 5000000 };
const plan = [{ startsOn: "2026-10-01", settings, alreadySpent: 0 }];
const budget = (today = "2026-12-10") => {
  const spends = list.filter((t) => t.localDate.slice(0, 7) === today.slice(0, 7) && t.type === "expense").map((t) => ({ localDate: t.localDate, amount: t.amount, countsAgainstPocket: t.categoryId !== "rent" }));
  return ok({ ...budgetOn(plan, spends, today), timeline: planTimeline(plan, spends, today), plan, spends, settings, today, currency: "INR", timezone: "Asia/Kolkata" });
};
const show = (at: string) => render(<QueryClientProvider client={new QueryClient()}><PrefsProvider><MemoryRouter initialEntries={[at]}>{at.startsWith("/analytics") ? <Analytics /> : <Reports />}</MemoryRouter></PrefsProvider></QueryClientProvider>);

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem("sb-x-auth-token", JSON.stringify({ user: { id: "u1" } }));
  window.matchMedia = ((q: string) => ({ matches: q.includes("min-width"), addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia;
  api.useBudget.mockImplementation((day?: string) => budget(day));
  api.useProfile.mockReturnValue(ok({ isDemo: false, fullName: "Asha" }));
  api.useCategories.mockReturnValue(ok(categories));
  api.useTransactions.mockImplementation((m: string) => ok(list.filter((t) => t.localDate.startsWith(m))));
  api.useYear.mockImplementation((y: string) => ok(list.filter((t) => t.localDate.startsWith(y))));
  api.useFirstLogged.mockReturnValue(ok("2026-10-01"));
  api.useMonthNote.mockReturnValue(ok("Goa in January"));
  api.useSaveMonthNote.mockReturnValue({ mutateAsync: vi.fn(async () => {}) });
});
afterEach(cleanup);

it("an unfinished month is compared with the same days of the last one", () => {
  show("/analytics");
  const against = screen.getByRole("region", { name: "Against November" });
  expect(within(against).getByText("same 10 days")).toBeTruthy();
  expect(within(against).getByText("+150%")).toBeTruthy(); // 5,000 against 2,000: the 9,000 of 30 November isn't in it
  expect(within(against).getByText("In all ₹6,000 against ₹5,000, +20%.")).toBeTruthy();
  expect(screen.getByText("₹5,000 against ₹2,000. Swiggy is ₹4,000 of it.")).toBeTruthy();
  expect(screen.getByText("Food · ₹5,000")).toBeTruthy();
});
it("a past month shows final numbers, and a first month says why there is nothing to compare", () => {
  show("/analytics?month=2026-11");
  expect(screen.getByText("₹46,000 less than October")).toBeTruthy();
  expect(screen.getByText("₹32,000")).toBeTruthy(); // 46,000 of pocket money, 14,000 spent
  expect(screen.getByText("whole months")).toBeTruthy();
  cleanup();
  show("/analytics?month=2026-10");
  expect(screen.queryByRole("region", { name: /^Against/ })).toBeNull();
});
it("the monthly report puts the plan next to what happened", () => {
  show("/reports");
  const row = (name: string) => within(screen.getAllByRole("rowheader", { name })[0].closest("tr")!).getAllByRole("cell").map((c) => c.textContent);
  expect(row("Income")).toEqual(["Planned ₹85,000", "₹85,000", "—"]);
  expect(row("Fixed costs")).toEqual(["Planned ₹22,000", "₹22,000", "—"]);
  expect(row("Savings 20%")).toEqual(["Planned ₹17,000", "—", "Set aside in your plan"]);
  expect(row("Pocket money")).toEqual(["Planned ₹46,000", "₹6,000", "₹40,000 left"]);
  expect(document.querySelector(".print-only")?.textContent).toContain("Goa in January");
});
it("prints under the report's own name", () => {
  const print = vi.spyOn(window, "print").mockImplementation(() => { expect(document.title).toBe("FinanceTask December 2026"); });
  document.title = "FinanceTask";
  show("/reports");
  fireEvent.click(screen.getByRole("button", { name: "Save as PDF" }));
  expect(print).toHaveBeenCalled();
  fireEvent(window, new Event("afterprint"));
  expect(document.title).toBe("FinanceTask");
});
it("the year adds up, bills included, and names the best and the hardest month", () => {
  show("/reports?view=yearly");
  const months = screen.getByRole("region", { name: "2026 by month" });
  expect(within(months).getAllByRole("rowheader").map((r) => r.textContent)).toEqual(["October", "November", "December so far"]);
  expect(within(months).getByText("₹14,000 over")).toBeTruthy();
  expect(within(screen.getByRole("region", { name: "Best month" })).getByText("November")).toBeTruthy();
  expect(within(screen.getByRole("region", { name: "Hardest month" })).getByText("October")).toBeTruthy();
  expect(screen.getByText("You logged your first entry in October.", { exact: false })).toBeTruthy();
  expect((screen.getByRole("button", { name: "Previous year, 2025" }) as HTMLButtonElement).disabled).toBe(true);
});
it("a note saves by itself, and one that fails is kept when the page is left", async () => {
  const save = vi.fn().mockRejectedValue(new Error("Failed to fetch"));
  api.useSaveMonthNote.mockReturnValue({ mutateAsync: save });
  const qc = new QueryClient(), page = () => render(<QueryClientProvider client={qc}><PrefsProvider><MemoryRouter initialEntries={["/reports"]}><Reports /></MemoryRouter></PrefsProvider></QueryClientProvider>);
  page();
  fireEvent.change(screen.getByLabelText("Notes for December 2026"), { target: { value: "New phone" } });
  await act(() => new Promise((r) => setTimeout(r, 900)));
  expect(save).toHaveBeenCalledWith({ month: "2026-12", body: "New phone" });
  expect(screen.getByRole("alert").textContent).toContain("Not saved. Check your connection");
  expect(anyUnsaved()).toBe(true);
  cleanup();
  save.mockResolvedValue(undefined);
  save.mockRejectedValueOnce(new Error("Failed to fetch"));
  await act(async () => { page(); });
  expect((screen.getByLabelText("Notes for December 2026") as HTMLTextAreaElement).value).toBe("New phone");
  // It is tried at once, and that fails too.
  await waitFor(() => fireEvent.click(screen.getByRole("button", { name: "Try again" })));
  await waitFor(() => expect(screen.getByText("✓ Saved")).toBeTruthy());
  await waitFor(() => expect(anyUnsaved()).toBe(false));
});
it("the PDF has the note as typed, and hidden amounts don't show in the preview or a tooltip", async () => {
  api.useSaveMonthNote.mockReturnValue({ mutateAsync: () => new Promise(() => {}) });
  const { container } = show("/reports");
  fireEvent.change(screen.getByLabelText("Notes for December 2026"), { target: { value: "Not saved yet" } });
  expect(document.querySelector(".print-only")!.textContent).toContain("Not saved yet");
  expect((container.querySelector(".paper") as HTMLElement).style.filter).toBe("");
  cleanup();
  localStorage.setItem("financetask.prefs", JSON.stringify({ privacy: true }));
  const hidden = show("/reports?view=yearly").container;
  expect((hidden.querySelector(".paper") as HTMLElement).style.filter).toContain("blur");
  expect(hidden.querySelector("svg title")).toBeNull();
  cleanup();
  expect(show("/analytics").container.querySelector("li[title*='₹']")).toBeNull();
});
it("a category that changed group is left out of both months, and a month that can't load is named", () => {
  api.useCategories.mockReturnValue(ok(categories.map((c) => (c.id === "fun" ? { ...c, kind: "variable", kindHistory: [{ kind: "pocket", until: "2026-12-09" }] } : c))));
  show("/analytics");
  expect(within(screen.getByRole("region", { name: "Against November" })).queryByText("Fun")).toBeNull();
  cleanup();
  api.useTransactions.mockImplementation((m: string) => (m === "2026-12" ? ok(list.filter((t) => t.localDate.startsWith(m))) : { data: undefined, isError: true, error: new Error("x"), refetch: vi.fn() }));
  show("/analytics");
  expect(screen.getByText("Couldn't load November to compare with")).toBeTruthy();
});
