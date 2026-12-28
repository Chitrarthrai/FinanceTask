import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { budgetOn, computeBudget, greeting, groupByDay, parseAmount, planTimeline, timeOfDay, type BudgetSettings, type BudgetVersion, type SpendEntry } from "@financetask/core";
import { ApiError, type Transaction } from "@financetask/api";
import { MemoryRouter, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Home } from "./Home";
import { Settings } from "./Settings";
import { onlineManager, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BudgetDraftProvider } from "../lib/budgetDraft";
import { queryClient } from "../lib/queryClient";
import { RowDraftsProvider } from "../lib/rowDrafts";
import { UndoProvider } from "../lib/undo";
import { parseBudget } from "../lib/budgetForm";
import { goodPassword } from "@financetask/core";
import { Transactions } from "./Transactions";
import { PrefsProvider } from "../lib/prefs";
import { planets } from "../ui/galaxy";
import * as csv from "../lib/csv";
import { toCsv } from "../lib/csv";
import { Login } from "./Login";
import * as lastCopy from "../lib/lastCopy";

const api = vi.hoisted(() => ({
  useBudget: vi.fn(), useProfile: vi.fn(), useTransactions: vi.fn(), useCategories: vi.fn(), useOpenTasks: vi.fn(),
  useWaiting: vi.fn(() => ({ data: [] })), useUpdateTask: vi.fn(), useTasks: vi.fn(), useTasksDue: vi.fn(), useCreateTask: vi.fn(), useNotDone: vi.fn(), useDeleteTask: vi.fn(), useCreateTransaction: vi.fn(), useUpdateTransaction: vi.fn(), useDeleteTransaction: vi.fn(), useRestoreTransaction: vi.fn(),
  useSearchTransactions: vi.fn(), useNotes: vi.fn(() => ({ data: [] })), useSetReceipt: vi.fn(), useSetRepeat: vi.fn(), useRepeats: vi.fn(), useApiClient: vi.fn(() => ({ auth: {} })), useSaveBudget: vi.fn(), useSaveProfile: vi.fn(),
  signOut: vi.fn(), signOutEverywhere: vi.fn(), exportRows: vi.fn(),
}));
vi.mock("@financetask/api", async (original) => ({ ...(await original<object>()), ...api }));

const settings: BudgetSettings = {
  monthlySalary: 8500000, fixed: [{ name: "Rent", amount: 2850000 }], variable: [{ name: "Power", amount: 320000 }],
  savings: { mode: "percent", value: 20 }, emergencyFund: 5000000,
};
const spends: SpendEntry[] = [
  { amount: 2710000, localDate: "2026-12-10", countsAgainstPocket: true },
  { amount: 7000, localDate: "2026-12-21", countsAgainstPocket: true },
  { amount: 35000, localDate: "2026-12-21", countsAgainstPocket: true },
];
const budgetData = (s = settings, plan: BudgetVersion[] = [{ startsOn: "2000-01-01", settings: s, alreadySpent: 0 }]) => ({
  ...budgetOn(plan, spends, "2026-12-21"), currency: "INR", timezone: "Asia/Kolkata", today: "2026-12-21",
  timeline: planTimeline(plan, spends, "2026-12-21"), settings: s, plan, spends,
});
const tx = (over: Partial<Transaction>): Transaction => ({
  id: "t1", type: "expense", amount: 7000, title: "Chai & samosa", categoryId: "food", occurredAt: "2026-12-21T05:50:00Z", localDate: "2026-12-21",
  source: "manual", reviewStatus: "approved", paymentMethod: "Cash", notes: null, receiptPath: null, recurringRuleId: null, ...over,
});
const ok = (data: unknown) => ({ isSuccess: true, isError: false, data, error: null, refetch: vi.fn() });
const mutation = (mutateAsync = vi.fn(async () => undefined as unknown)) => ({ mutateAsync, mutate: vi.fn(), reset: vi.fn(), isPending: false, isError: false, error: null });

const screenIs = (wide: boolean) => { window.matchMedia = ((q: string) => ({ matches: wide && q.includes("min-width"), addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia; };

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-21T12:00:00Z") });
  screenIs(false);
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute("open", ""); };
  api.useBudget.mockReturnValue(ok(budgetData()));
  api.useProfile.mockReturnValue(ok({ fullName: "Aarav Shah", timezone: "Asia/Kolkata", currency: "INR", isDemo: true }));
  api.useTransactions.mockReturnValue(ok([tx({}), tx({ id: "t2", title: "Uber", amount: 35000, categoryId: null }), tx({ id: "t3", title: "Salary", type: "income", amount: 8500000, categoryId: "pay", localDate: "2026-12-01" })]));
  api.useCategories.mockReturnValue(ok([
    { id: "food", name: "Food", kind: "pocket", color: "#F97316", icon: null, monthlyLimit: 8000 },
    { id: "pay", name: "Salary", kind: "income", color: "#10B981", icon: null, monthlyLimit: null },
  ]));
  api.useRepeats.mockReturnValue(ok([]));
  api.useSearchTransactions.mockReturnValue({ ...ok(undefined), isSuccess: false });
  api.useTasks.mockReturnValue(ok([]));
  api.useOpenTasks.mockReturnValue(ok([{ id: "k", title: "Pay electricity bill", status: "todo", priority: "high", dueAt: "2026-12-21T12:30:00Z" }]));
  for (const h of [api.useUpdateTask, api.useCreateTask, api.useNotDone, api.useDeleteTask, api.useCreateTransaction, api.useUpdateTransaction, api.useDeleteTransaction, api.useRestoreTransaction, api.useSetReceipt, api.useSetRepeat, api.useSaveBudget, api.useSaveProfile]) h.mockReturnValue(mutation());
});
afterEach(() => { cleanup(); vi.useRealTimers(); localStorage.clear(); });
const show = (ui: React.ReactElement, at = "/transactions") => render(<QueryClientProvider client={new QueryClient()}><PrefsProvider><RowDraftsProvider><UndoProvider><MemoryRouter initialEntries={[at]}>{ui}</MemoryRouter></UndoProvider></RowDraftsProvider></PrefsProvider></QueryClientProvider>);

describe("Home", () => {
  /** A sentence whose amounts sit in their own spans. */
  const sentence = (text: string) => screen.getByText((_, el) => el?.tagName === "P" && el.textContent === text);
  const back = (days: number) => { for (let i = 0; i < days; i++) fireEvent.keyDown(screen.getByRole("slider"), { key: "ArrowLeft" }); };
  it("shows today's allowance, what tomorrow gets, and the near-limit category", () => {
    show(<Home />);
    expect(screen.getByTestId("hero-remaining").textContent).toBe("₹416.36");
    expect(screen.getByText("↗ Stop here and tomorrow rises to ₹878")).toBeTruthy();
    expect(screen.getByText(/87% of ₹80 · near limit/)).toBeTruthy();
    expect(screen.getByText("Today · 6:00 PM")).toBeTruthy();
  });
  it("arrow keys on the timeline look back, keep the focus, and stop at today", () => {
    show(<Home />, "/");
    const slider = screen.getByRole("slider");
    slider.focus();
    fireEvent.keyDown(slider, { key: "ArrowLeft" });
    expect(slider.getAttribute("aria-valuetext")).toContain("20 Dec: spent ₹0");
    expect(screen.getByText("Spent on Sun 20 Dec")).toBeTruthy();
    expect(document.activeElement).toBe(slider);
    fireEvent.keyDown(slider, { key: "End" });
    fireEvent.keyDown(slider, { key: "ArrowRight" });
    expect(slider.getAttribute("aria-valuenow")).toBe("21");
    expect(screen.getByText("Left to spend today")).toBeTruthy();
  });
  it("a past day shows what was spent against that day's allowance, never what is left", () => {
    api.useTransactions.mockReturnValue(ok([
      tx({}),
      tx({ id: "p1", title: "Laptop", amount: 2710000, categoryId: null, localDate: "2026-12-10" }),
      tx({ id: "p2", title: "Rent", amount: 2850000, categoryId: "rent", localDate: "2026-12-10" }),
      tx({ id: "p3", title: "Refund", type: "income", amount: 5000, categoryId: "pay", localDate: "2026-12-10" }),
      tx({ id: "p4", title: "Card swipe", amount: 900, localDate: "2026-12-10", reviewStatus: "pending" }),
    ]));
    api.useCategories.mockReturnValue(ok([{ id: "food", name: "Food", kind: "pocket", color: "#F97316", icon: null, monthlyLimit: null }, { id: "rent", name: "Rent", kind: "fixed", color: null, icon: null, monthlyLimit: null }, { id: "pay", name: "Salary", kind: "income", color: null, icon: null, monthlyLimit: null }]));
    screenIs(true);
    show(<Home />, "/");
    back(11);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Home · Thu 10 Dec");
    expect(screen.getByTestId("hero-remaining").textContent).toBe("₹27,100.00");
    // 36,300 over 22 days = 1,650 for the 10th
    expect(sentence("of ₹1,650.00 that day · over by ₹25,450.00")).toBeTruthy();
    const day = within(screen.getByRole("list", { name: "That day's spending" }));
    expect(day.getAllByRole("listitem").map((l) => l.textContent)).toEqual(["Laptop−₹27,100.00", "RentNot pocket money−₹28,500.00", "Card swipeTo review−₹9.00"]);
    expect(screen.queryByText("Where it went")).toBeNull();
  });
  it("says a day closed under its allowance, and T, the button or the pill go back to today", () => {
    screenIs(true);
    show(<Home />, "/");
    back(1);
    expect(sentence("of ₹766.66 that day · under by ₹766.66 ✓")).toBeTruthy(); // 9,200 over 12 days
    expect(screen.getByText("Nothing spent that day.")).toBeTruthy();
    fireEvent.keyDown(document.body, { key: "ArrowLeft" });
    expect(screen.getByText("Spent on Sat 19 Dec")).toBeTruthy();
    fireEvent.keyDown(document.body, { key: "t" });
    expect(screen.getByTestId("hero-remaining").textContent).toBe("₹416.36");
    fireEvent.keyDown(screen.getByRole("slider"), { key: "ArrowLeft" });
    fireEvent.click(screen.getByRole("button", { name: /Back to today · ₹416\.36 left/ }));
    expect(screen.getByText("Left to spend today")).toBeTruthy();
    fireEvent.keyDown(screen.getByRole("slider"), { key: "ArrowLeft" });
    fireEvent.click(screen.getByRole("link", { name: /₹416\.36 left today/ }));
    expect(screen.getByText("Left to spend today")).toBeTruthy();
  });
  it("a drag keeps following the pointer when the timeline changes size under it", () => {
    screenIs(true);
    show(<Home />, "/");
    const slider = screen.getByRole("slider");
    const box = vi.spyOn(slider, "getBoundingClientRect").mockReturnValue({ left: 0, width: 310 } as DOMRect);
    // jsdom has no PointerEvent, so buttons has to be carried by a MouseEvent
    const at = (type: string, clientX: number) => fireEvent(slider, new MouseEvent(type, { bubbles: true, clientX, buttons: 1 }));
    at("pointerdown", 205);
    at("pointermove", 195); // the 20th
    box.mockReturnValue({ left: -100, width: 410 } as DOMRect); // the past-day layout is wider
    at("pointermove", 194);
    expect(slider.getAttribute("aria-valuenow")).toBe("20");
  });
  it("a past day keeps the budget it had, and a day before the first budget says so", () => {
    const plan = [{ startsOn: "2026-12-05", settings, alreadySpent: 0 }, { startsOn: "2026-12-20", settings: { ...settings, monthlySalary: 9000000 }, alreadySpent: 0 }];
    api.useBudget.mockReturnValue(ok(budgetData(settings, plan)));
    show(<Home />, "/");
    back(11);
    expect(sentence("of ₹1,650.00 that day · over by ₹25,450.00")).toBeTruthy();
    back(9);
    expect(screen.getByText("Your budget hadn't started yet")).toBeTruthy();
    expect(screen.getByRole("slider").getAttribute("aria-valuetext")).toBe("1 Dec: spent ₹0, no budget yet");
    expect(screen.queryByText(/that day · /)).toBeNull();
  });
  it("says when the salary is due while nothing has come in", () => {
    api.useBudget.mockReturnValue(ok(budgetData({ ...settings, salaryDay: 25 })));
    api.useTransactions.mockReturnValue(ok([]));
    show(<Home />);
    expect(screen.getByText("Nothing received yet · salary due on the 25th")).toBeTruthy();
    cleanup();
    api.useBudget.mockReturnValue(ok(budgetData({ ...settings, salaryDay: 1 })));
    show(<Home />);
    expect(screen.getByText("Nothing received yet · salary was due on the 1st")).toBeTruthy();
  });
  it("says so when a saved budget waits for tomorrow, instead of crediting today's restraint", () => {
    const lower = { ...settings, monthlySalary: 8000000 };
    api.useBudget.mockReturnValue(ok(budgetData(lower, [{ startsOn: "2000-01-01", settings, alreadySpent: 0 }, { startsOn: "2026-12-22", settings: lower, alreadySpent: 0 }])));
    show(<Home />);
    expect(screen.getByText("Your new budget starts tomorrow: ₹478 a day")).toBeTruthy();
    expect(screen.queryByText(/Stop here/)).toBeNull();
  });
  it("a saved budget that leaves nothing a day says why, and leads to the budget", () => {
    const waiting = (over: Partial<BudgetSettings>) => {
      const s = { ...settings, ...over };
      api.useBudget.mockReturnValue(ok(budgetData(s, [{ startsOn: "2000-01-01", settings, alreadySpent: 0 }, { startsOn: "2026-12-22", settings: s, alreadySpent: 0 }])));
      show(<Home />);
    };
    waiting({ monthlySalary: 5000000 });
    expect(sentence("Your new budget starts tomorrow: ₹0 a day. You've already spent more than it has for December. See your budget")).toBeTruthy();
    expect(screen.getByRole("link", { name: "See your budget" }).getAttribute("href")).toBe("/settings/budget");
    cleanup();
    waiting({ monthlySalary: 3000000 });
    expect(sentence("Your new budget starts tomorrow: ₹0 a day. Its costs and savings are more than the salary. See your budget")).toBeTruthy();
  });
  it("says when the month's money ran out, and what came from the emergency fund", () => {
    const over = budgetData({ ...settings, monthlySalary: 7000000 }); // 24,300 to spend, 27,520 spent
    api.useBudget.mockReturnValue(ok(over));
    show(<Home />);
    expect(screen.getByTestId("hero-remaining").textContent).toBe("₹0.00");
    expect(screen.getByText("December's pocket money ran out on Thu 10 Dec.")).toBeTruthy();
    expect(screen.getByText("₹3,220.00 used from your emergency fund this month")).toBeTruthy();
    expect(screen.getByText("₹46,780.00 left in it. New spending comes from there until January's budget starts on Fri 1 Jan.")).toBeTruthy();
    expect(screen.getByText("⚠ Tomorrow also starts at ₹0.00")).toBeTruthy();
  });
  it("a used-up month points to the bigger budget that starts tomorrow", () => {
    const low = { ...settings, monthlySalary: 7000000 };
    api.useBudget.mockReturnValue(ok(budgetData(settings, [{ startsOn: "2000-01-01", settings: low, alreadySpent: 0 }, { startsOn: "2026-12-22", settings, alreadySpent: 0 }])));
    show(<Home />);
    expect(screen.getByText("₹46,780.00 left in it. New spending comes from there until your new budget starts tomorrow.")).toBeTruthy();
  });
  it("a past day after the money ran out isn't called over", () => {
    api.useBudget.mockReturnValue(ok(budgetData({ ...settings, monthlySalary: 7000000 })));
    screenIs(true);
    show(<Home />, "/");
    back(1);
    expect(screen.getByText("The month's pocket money was already used up")).toBeTruthy();
    expect(screen.getByText("Money used up")).toBeTruthy();
    back(10);
    expect(sentence("of ₹1,104.54 that day · the month's money ran out")).toBeTruthy(); // 24,300 over 22 days
    expect(screen.queryByText(/over by|^Over$/)).toBeNull();
  });
  it("doesn't promise an emergency fund that is empty or used up", () => {
    api.useBudget.mockReturnValue(ok(budgetData({ ...settings, monthlySalary: 7000000, emergencyFund: 100000 })));
    show(<Home />);
    expect(screen.getByText("Your emergency fund is used up")).toBeTruthy();
    expect(screen.getByText("₹2,220.00 more is spent than the budget and the fund together.")).toBeTruthy();
    cleanup();
    api.useBudget.mockReturnValue(ok(budgetData({ ...settings, monthlySalary: 7000000, emergencyFund: 0 })));
    show(<Home />);
    expect(screen.getByText("There is no emergency fund to draw from")).toBeTruthy();
    expect(screen.queryByText(/New spending comes from there/)).toBeNull();
  });
  it("doesn't call an emergency fund that was never filled untouched", () => {
    api.useBudget.mockReturnValue(ok(budgetData({ ...settings, emergencyFund: 0 })));
    show(<Home />);
    expect(screen.getByText("Nothing set aside yet")).toBeTruthy();
    expect(screen.queryByText(/Untouched/)).toBeNull();
  });
  it("welcomes a new user with the four steps and no amount anywhere", () => {
    screenIs(true);
    api.useBudget.mockReturnValue(ok(budgetData({ ...settings, monthlySalary: 0 })));
    show(<Home />, "/");
    expect(screen.getByRole("heading", { name: "Let's find what you can spend each day" })).toBeTruthy();
    expect(screen.getByText("Welcome, Aarav")).toBeTruthy();
    expect(within(screen.getByRole("list", { name: "Budget setup" })).getAllByRole("listitem")).toHaveLength(4);
    expect(screen.getByRole("link", { name: /^Set up my budget/ }).getAttribute("href")).toBe("/setup");
    expect(screen.queryByTestId("hero-remaining")).toBeNull();
    expect(screen.queryByRole("slider")).toBeNull();
    expect(document.querySelector("main")!.textContent).not.toContain("₹");
  });
  it("a new user on a phone can still add an expense", () => {
    api.useBudget.mockReturnValue(ok(budgetData({ ...settings, monthlySalary: 0 })));
    show(<Home />, "/");
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Welcome, Aarav");
    fireEvent.click(screen.getByRole("button", { name: /^Add an expense/ }));
    expect(screen.getByRole("dialog")).toBeTruthy();
  });
  it("arrow keys look back straight away, without choosing the chart first", () => {
    show(<Home />, "/");
    fireEvent.keyDown(document.body, { key: "ArrowRight" }); // nothing after today
    expect(screen.getByText("Left to spend today")).toBeTruthy();
    fireEvent.keyDown(document.body, { key: "ArrowLeft" });
    expect(screen.getByText("Spent on Sun 20 Dec")).toBeTruthy();
  });
  it("leaves a category out when categories didn't load, instead of saying there is none", () => {
    api.useCategories.mockReturnValue({ ...ok(undefined), isSuccess: false, isError: true, error: new Error("down") });
    show(<Home />, "/");
    expect(screen.getAllByText(/^No category/)).toHaveLength(1); // Uber really has none
    expect(screen.getByText(/^Cash · 11:20/)).toBeTruthy();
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
    fireEvent.click(screen.getByRole("button", { name: "Clear search" }));
    expect(screen.getByText("Chai & samosa")).toBeTruthy();
  });
  it("deletes from the panel, then Undo restores the same row", async () => {
    const remove = mutation(), restore = mutation();
    api.useDeleteTransaction.mockReturnValue(remove);
    api.useRestoreTransaction.mockReturnValue(restore);
    show(<Transactions />);
    fireEvent.click(screen.getByRole("button", { name: /Chai & samosa/ }));
    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    expect(await screen.findByText("Today's left is now ₹486.36")).toBeTruthy(); // 416.36 + 70
    fireEvent.click(screen.getByRole("button", { name: /^Undo/ }));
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
    expect(panel.getAllByRole("alert")[0].textContent).toContain("Enter an amount above 0");
    expect(create.mutateAsync).not.toHaveBeenCalled();
    fireEvent.change(panel.getByLabelText(/Amount/), { target: { value: "1,250.50" } });
    fireEvent.change(panel.getByLabelText("Title"), { target: { value: "Shoes" } });
    fireEvent.click(panel.getByRole("button", { name: "Add ₹1,250.50" }));
    await waitFor(() => expect(create.mutateAsync).toHaveBeenCalledWith(expect.objectContaining({ amount: 125050, title: "Shoes", type: "expense" })));
    expect((panel.getByLabelText("Title") as HTMLInputElement).value).toBe("Shoes");
  });
});

it("while offline a save fails at once instead of waiting silently", async () => {
  onlineManager.setOnline(false);
  try {
    const save = queryClient.getMutationCache().build(queryClient, { mutationFn: async () => { throw new TypeError("Failed to fetch"); } });
    const outcome = save.execute(undefined).catch((e: Error) => e.message);
    expect(await Promise.race([outcome, new Promise((r) => setTimeout(r, 200, "still waiting"))])).toBe("Failed to fetch");
  } finally {
    onlineManager.setOnline(true);
  }
});

it("while offline a page says so instead of loading for ever", async () => {
  onlineManager.setOnline(false);
  try {
    const load = queryClient.fetchQuery({ queryKey: ["offline-test"], queryFn: async () => { throw new TypeError("Failed to fetch"); }, retry: false }).catch((e: Error) => e.message);
    expect(await Promise.race([load, new Promise((r) => setTimeout(r, 200, "still waiting"))])).toBe("Failed to fetch");
  } finally {
    onlineManager.setOnline(true);
    queryClient.clear();
  }
});

describe("Phone sheet", () => {
  it("opens with the cursor in Amount", () => {
    show(<Transactions />);
    fireEvent.click(screen.getByRole("button", { name: "Add transaction" }));
    expect(document.activeElement).toBe(within(screen.getByRole("dialog")).getByLabelText(/^Amount/));
  });
  it("says a repeat carries on when one entry is deleted", () => {
    api.useRepeats.mockReturnValue(ok([{ id: "rule", frequency: "monthly", active: true, nextDate: "2027-01-21" }]));
    api.useTransactions.mockReturnValue(ok([tx({ recurringRuleId: "rule" }), tx({ id: "t2", title: "Uber" })]));
    show(<Transactions />);
    fireEvent.click(screen.getByRole("button", { name: /^Uber/ }));
    expect(screen.queryByText(/doesn't stop its repeat/)).toBeNull();
    cleanup();
    show(<Transactions />);
    fireEvent.click(screen.getByRole("button", { name: /^Chai/ }));
    expect(screen.getByText(/Deleting this one doesn't stop its repeat/)).toBeTruthy();
  });
  it("tapping the guessed category keeps it", () => {
    show(<Transactions />);
    fireEvent.click(screen.getByRole("button", { name: "Add transaction" }));
    fireEvent.change(screen.getByLabelText("Title"), { target: { value: "Zomato" } });
    const food = screen.getByRole("radio", { name: "Food" }) as HTMLInputElement;
    expect(food.checked).toBe(true);
    fireEvent.click(food);
    expect(food.checked).toBe(true);
  });
  it("on Home, says when the entry went into another month", async () => {
    api.useCreateTransaction.mockReturnValue(mutation(vi.fn(async () => tx({ id: "new", title: "Old bill", localDate: "2026-11-02" }))));
    show(<Home />, "/");
    fireEvent.click(screen.getByRole("button", { name: "Add transaction" }));
    const sheet = within(screen.getByRole("dialog"));
    fireEvent.change(sheet.getByLabelText(/^Amount/), { target: { value: "10" } });
    fireEvent.change(sheet.getByLabelText("Title"), { target: { value: "Old bill" } });
    fireEvent.click(sheet.getByRole("button", { name: /^Add ₹10/ }));
    expect(await screen.findByText("“Old bill” is in November 2026.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Show November" })).toBeTruthy();
  });
});

describe("Demo", () => {
  const real = () => api.useProfile.mockReturnValue(ok({ fullName: "Asha Rao", timezone: "Asia/Kolkata", currency: "INR", isDemo: false, email: "a@b.in" }));
  const Where = () => { const l = useLocation(); return <p>at {l.pathname + l.search}</p>; };
  it("says whose numbers these are, and only there", () => {
    show(<Transactions />);
    expect(screen.getByRole("note", { name: "Demo account" }).textContent).toContain("You're exploring sample data for “Aarav”.");
    cleanup();
    real();
    show(<Transactions />);
    expect(screen.queryByRole("note", { name: "Demo account" })).toBeNull();
  });
  it("Create free account leaves the demo first, and stays when that fails", async () => {
    api.signOut.mockRejectedValueOnce(new Error("Failed to fetch")).mockResolvedValue(undefined);
    show(<><Transactions /><Where /></>);
    fireEvent.click(screen.getByRole("button", { name: "Create free account" }));
    expect((await screen.findByRole("alert")).textContent).toContain("Couldn't leave the demo.");
    expect(screen.getByText("at /transactions")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Create free account" }));
    expect(await screen.findByText("at /login?signup=1")).toBeTruthy();
  });
  it("export says why it is off, closes on Escape, and works on a real account", () => {
    const save = vi.spyOn(csv, "download").mockImplementation(() => {});
    show(<Transactions />);
    const button = screen.getByRole("button", { name: "Export CSV" });
    fireEvent.click(button);
    const why = screen.getByRole("dialog", { name: "Export is off in the demo" });
    expect(document.activeElement).toBe(why);
    expect(save).not.toHaveBeenCalled();
    fireEvent.keyDown(why, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(button);
    fireEvent.click(button);
    fireEvent.click(screen.getByRole("button", { name: "Keep exploring" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    cleanup();
    real();
    show(<Transactions />);
    fireEvent.click(screen.getByRole("button", { name: "Export CSV" }));
    expect(save).toHaveBeenCalled();
    save.mockRestore();
  });
  it("asks before Create free account throws unsaved edits away", async () => {
    api.signOut.mockClear();
    api.signOut.mockResolvedValue(undefined);
    show(<BudgetDraftProvider><Routes><Route path="/settings/:section?" element={<Settings />} /></Routes></BudgetDraftProvider>, "/settings/budget");
    fireEvent.change(screen.getByLabelText(/^Salary, after tax/), { target: { value: "123456" } });
    fireEvent.click(screen.getByRole("button", { name: "Create free account" }));
    expect(screen.getByRole("alert").textContent).toContain("Your unsaved changes will be lost.");
    expect(api.signOut).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Keep editing" }));
    expect((screen.getByLabelText(/^Salary, after tax/) as HTMLInputElement).value).toBe("123456");
    fireEvent.click(screen.getByRole("button", { name: "Create free account" }));
    fireEvent.click(screen.getByRole("button", { name: "Leave without saving" }));
    await waitFor(() => expect(api.signOut).toHaveBeenCalledTimes(1));
  });
  it("still knows it is the demo when only the kept copy is there", () => {
    api.useProfile.mockReturnValue({ ...ok(undefined), isSuccess: false });
    const kept = vi.spyOn(lastCopy, "keptDemo").mockReturnValue({ name: "Aarav Shah" });
    const save = vi.spyOn(csv, "download").mockImplementation(() => {});
    show(<Transactions />);
    expect(screen.getByRole("note", { name: "Demo account" }).textContent).toContain("for “Aarav”");
    fireEvent.click(screen.getByRole("button", { name: "Export CSV" }));
    expect(screen.getByRole("dialog", { name: "Export is off in the demo" })).toBeTruthy();
    expect(save).not.toHaveBeenCalled();
    kept.mockRestore(); save.mockRestore();
  });
  it("the sign-in page opens on a new account when asked", () => {
    show(<Login demo={{}} />, "/login?signup=1");
    expect((screen.getByRole("radio", { name: "Create account" }) as HTMLInputElement).checked).toBe(true);
  });
});

describe("Loading, failed, empty and no matches", () => {
  const waiting = { ...ok(undefined), isSuccess: false, isPending: true };
  const failed = (data?: unknown) => ({ ...ok(data), isSuccess: false, isError: true, error: new Error("Failed to fetch"), dataUpdatedAt: Date.parse("2026-12-21T16:11:00Z") });
  it("shows shapes while loading, and says so after 8 seconds", () => {
    vi.useRealTimers();
    vi.useFakeTimers({ now: new Date("2026-12-21T12:00:00Z") });
    api.useTransactions.mockReturnValue(waiting);
    show(<Transactions />);
    expect(screen.getByText("Loading December's transactions")).toBeTruthy();
    expect(screen.queryByText(/taking longer/)).toBeNull();
    act(() => { vi.advanceTimersByTime(8100); });
    expect(screen.getByText(/This is taking longer than usual/)).toBeTruthy();
  });
  it("says what couldn't load, that nothing is lost, and tries again", () => {
    const list = failed();
    api.useTransactions.mockReturnValue(list);
    show(<Transactions />);
    expect(screen.getByRole("heading", { name: "Couldn't load December's transactions" })).toBeTruthy();
    fireEvent.click(within(screen.getByRole("alert")).getByRole("button", { name: "Try again" }));
    expect(list.refetch).toHaveBeenCalled();
  });
  it("keeps the rows when a refresh fails, and says from when they are", () => {
    const list = failed([tx({})]);
    api.useTransactions.mockReturnValue(list);
    show(<Transactions />);
    expect(screen.getByText("Couldn't refresh. This is what loaded at 9:41 PM.")).toBeTruthy();
    expect(screen.getByRole("button", { name: /^Chai/ })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(list.refetch).toHaveBeenCalled();
  });
  it("offers the copy kept on this device when the month can't load", () => {
    const show_ = vi.spyOn(lastCopy, "showCopy").mockReturnValue(true);
    vi.spyOn(lastCopy, "copyTime").mockReturnValue("9:41 PM");
    api.useTransactions.mockReturnValue(failed());
    show(<Transactions />);
    fireEvent.click(screen.getByRole("button", { name: "Show what loaded at 9:41 PM" }));
    expect(show_).toHaveBeenCalled();
    cleanup();
    show(<Transactions />, "/transactions?month=2026-10"); // only this month is kept
    expect(screen.queryByRole("button", { name: /Show what loaded/ })).toBeNull();
    vi.restoreAllMocks();
  });
  it("without internet the copy is offered at once, not after the tries run out", () => {
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    vi.spyOn(lastCopy, "copyTime").mockReturnValue("9:41 PM");
    api.useBudget.mockReturnValue(waiting);
    show(<Home />);
    expect(screen.getByText(/^You're offline\./)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Show what loaded at 9:41 PM" })).toBeTruthy();
    vi.restoreAllMocks();
  });
  it("Settings says when its numbers are a copy", () => {
    api.useBudget.mockReturnValue({ ...ok(budgetData()), isError: true, error: new Error("Failed to fetch"), dataUpdatedAt: Date.parse("2026-12-21T16:11:00Z") });
    show(<BudgetDraftProvider><Routes><Route path="/settings/:section?" element={<Settings />} /></Routes></BudgetDraftProvider>, "/settings/budget");
    expect(screen.getByText("Couldn't refresh. This is what loaded at 9:41 PM.")).toBeTruthy();
  });
  it("in all months an amount has to be exact, and the page says so", () => {
    show(<Transactions />);
    fireEvent.change(screen.getByLabelText("Search transactions"), { target: { value: "102" } });
    api.useSearchTransactions.mockReturnValue(ok([]));
    fireEvent.click(screen.getByRole("button", { name: "Search all months" }));
    expect(screen.getByText("Nothing in any month")).toBeTruthy();
    expect(screen.getByText("Across all months an amount has to match exactly.")).toBeTruthy();
    expect(document.activeElement!.textContent).toContain("Nothing in any month");
  });
  it("Back from a result returns to the search, without the other month's row", () => {
    const old = tx({ id: "o", title: "Dentist", localDate: "2026-09-04", occurredAt: "2026-09-04T05:50:00Z" });
    const BackButton = () => { const go = useNavigate(); return <button onClick={() => go(-1)}>browser back</button>; };
    api.useSearchTransactions.mockReturnValue(ok([old]));
    show(<><Transactions /><BackButton /></>);
    fireEvent.change(screen.getByLabelText("Search transactions"), { target: { value: "dentist" } });
    fireEvent.click(screen.getByRole("button", { name: "Search all months" }));
    fireEvent.click(screen.getByRole("button", { name: /^Dentist/ }));
    expect(screen.getByLabelText("Title")).toBeTruthy();
    fireEvent.click(screen.getByText("browser back"));
    expect(screen.queryByLabelText("Title")).toBeNull();
    expect((screen.getByLabelText("Search transactions") as HTMLInputElement).value).toBe("dentist");
    expect(screen.getByText("1 match in all months")).toBeTruthy();
  });
  it("Home says when its numbers are a copy", () => {
    api.useBudget.mockReturnValue({ ...ok(budgetData()), isError: true, error: new Error("Failed to fetch"), dataUpdatedAt: Date.parse("2026-12-21T16:11:00Z") });
    show(<Home />);
    expect(screen.getByText("Couldn't refresh. This is what loaded at 9:41 PM.")).toBeTruthy();
  });
  it("searches every month on request, and opens a result in its own month", () => {
    const old = tx({ id: "o", title: "Dentist", localDate: "2026-09-04", occurredAt: "2026-09-04T05:50:00Z" });
    show(<Transactions />);
    fireEvent.change(screen.getByLabelText("Search transactions"), { target: { value: "dentist" } });
    expect(screen.queryByText(/in all months/)).toBeNull();
    api.useSearchTransactions.mockReturnValue(ok([old]));
    fireEvent.click(screen.getByRole("button", { name: "Search all months" }));
    expect(api.useSearchTransactions).toHaveBeenLastCalledWith({ text: "dentist", type: undefined, categoryId: undefined, source: undefined });
    expect(screen.getByText("1 match in all months")).toBeTruthy();
    api.useTransactions.mockReturnValue(ok([old]));
    fireEvent.click(screen.getByRole("button", { name: /^Dentist/ }));
    expect(screen.getByText("September 2026")).toBeTruthy();
    expect((screen.getByLabelText("Title") as HTMLInputElement).value).toBe("Dentist");
  });
  it("searches every month even when this one has matches, and goes back to the month", () => {
    api.useTransactions.mockReturnValue(ok([tx({ id: "n", title: "Dentist now" })]));
    api.useSearchTransactions.mockReturnValue(ok([tx({ id: "n", title: "Dentist now" }), tx({ id: "o", title: "Dentist", localDate: "2026-09-04" })]));
    show(<Transactions />);
    fireEvent.change(screen.getByLabelText("Search transactions"), { target: { value: "dentist" } });
    expect(screen.queryByRole("button", { name: /^Dentist,/ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Search all months" }));
    expect(screen.getByText("2 matches in all months")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Only December" }));
    expect(screen.queryByText("2 matches in all months")).toBeNull();
  });
  it("Settings waits with shapes, and says what couldn't load", () => {
    const at = () => show(<BudgetDraftProvider><Routes><Route path="/settings/:section?" element={<Settings />} /></Routes></BudgetDraftProvider>, "/settings/budget");
    api.useBudget.mockReturnValue(waiting);
    at();
    expect(screen.getByText("Loading your budget")).toBeTruthy();
    cleanup();
    api.useBudget.mockReturnValue(failed());
    at();
    expect(screen.getByRole("heading", { name: "Couldn't load your budget" })).toBeTruthy();
  });
  it("an empty month offers the first expense", () => {
    api.useTransactions.mockReturnValue(ok([]));
    show(<Transactions />);
    expect(screen.getByRole("heading", { name: "No expenses in December yet" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Add an expense" }));
    expect(screen.getByRole("dialog")).toBeTruthy();
  });
  it("no matches: says what was searched, suggests the word meant, and drops one filter at a time", () => {
    show(<Transactions />);
    const search = screen.getByLabelText("Search transactions") as HTMLInputElement;
    fireEvent.change(search, { target: { value: "ubre" } });
    fireEvent.click(screen.getByRole("button", { name: /Did you mean Uber ?\?.*1 in December/ }));
    expect(search.value).toBe("Uber");
    expect(document.activeElement).toBe(search);
    fireEvent.change(screen.getByLabelText("Category"), { target: { value: "food" } });
    expect(screen.getByRole("heading", { name: "No transactions match “Uber” in Food" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Remove filter: Food" }));
    expect(screen.getByRole("button", { name: /^Uber/ })).toBeTruthy();
    fireEvent.change(search, { target: { value: "qqqq" } });
    fireEvent.click(screen.getByRole("button", { name: "Clear search" }));
    expect(search.value).toBe("");
  });
});

describe("Desktop", () => {
  it("keeps the top bar after scrolling, as one small group, and brings the title back at the top", () => {
    screenIs(true);
    show(<Transactions />);
    const bar = screen.getByRole("banner");
    const scroll = (y: number) => { Object.defineProperty(window, "scrollY", { value: y, configurable: true }); fireEvent.scroll(window); };
    expect(bar.dataset.compact).toBeUndefined();
    scroll(300);
    expect(bar.dataset.compact).toBe("true");
    expect(within(bar).getByRole("combobox", { name: "Ask or do anything" })).toBeTruthy();
    expect(within(bar).getByRole("heading", { name: "Transactions" })).toBeTruthy();
    scroll(0);
    expect(bar.dataset.compact).toBeUndefined();
  });
  beforeEach(() => screenIs(true));

  const row = (name: RegExp) => screen.getByRole("button", { name });
  const title = () => screen.getByLabelText("Title") as HTMLInputElement;
  const type = (label: string | RegExp, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

  it("shows the month's totals, and picking a row turns them into its editor", () => {
    show(<Transactions />);
    expect(screen.getByText("Spent ₹27,520.00 of ₹36,300.00")).toBeTruthy();
    const side = within(screen.getByRole("complementary", { name: "Summary" }));
    expect(side.getByText("December so far")).toBeTruthy();
    expect(side.getByText("₹85,000.00")).toBeTruthy();
    fireEvent.click(row(/^Uber/));
    expect(title().value).toBe("Uber");
    expect(screen.queryByRole("dialog")).toBeNull();
  });
  it("N starts an expense and I an income, but not while typing", () => {
    show(<Transactions />);
    fireEvent.keyDown(document.body, { key: "i" });
    expect(document.activeElement).toBe(screen.getByLabelText("Amount"));
    expect(screen.getByRole("button", { name: "Add income" })).toBeTruthy();
    fireEvent.keyDown(screen.getByLabelText("Where from?"), { key: "n" });
    expect(screen.getByRole("button", { name: "Add income" })).toBeTruthy();
    fireEvent.keyDown(document.body, { key: "n" });
    expect(screen.getByRole("button", { name: "Add expense" })).toBeTruthy();
  });
  it("⌘K reads “spent 250 on zomato” into the add line, guesses Food, and saves nothing", async () => {
    const create = mutation(vi.fn(async () => tx({ id: "new" })));
    api.useCreateTransaction.mockReturnValue(create);
    show(<Transactions />);
    fireEvent.keyDown(window, { key: "k", ctrlKey: true });
    const bar = screen.getByRole("combobox", { name: "Ask or do anything" });
    fireEvent.change(bar, { target: { value: "spent 250 on zomato" } });
    fireEvent.keyDown(bar, { key: "Tab" });
    expect((screen.getByLabelText("Amount") as HTMLInputElement).value).toBe("250.00");
    expect((screen.getByLabelText("What was it?") as HTMLInputElement).value).toBe("Zomato");
    expect(screen.getByRole("button", { name: "Category: Food" })).toBeTruthy();
    expect(create.mutateAsync).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Add expense" }));
    await waitFor(() => expect(create.mutateAsync).toHaveBeenCalledWith(expect.objectContaining({ amount: 25000, title: "Zomato", categoryId: "food" })));
  });
  it("a failed repeat says the expense is saved, and retrying doesn't add it again", async () => {
    const saved = tx({ id: "new", title: "Rent", amount: 1000 });
    const create = mutation(vi.fn(async () => saved)), repeat = mutation(vi.fn(async () => { throw new Error("offline"); }));
    api.useCreateTransaction.mockReturnValue(create);
    api.useSetRepeat.mockReturnValue(repeat);
    show(<Transactions />);
    type("Amount", "10");
    type("What was it?", "Rent");
    fireEvent.click(screen.getByRole("button", { name: "Doesn't repeat" }));
    fireEvent.click(screen.getByRole("radio", { name: "Every month. On the 21st · next 21 Jan" }));
    fireEvent.click(screen.getByRole("button", { name: "Add expense" }));
    expect((await screen.findByRole("alert")).textContent).toMatch(/Expense saved.*Monthly repeat didn't start.*21 Jan/);
    fireEvent.click(screen.getByRole("button", { name: "Start the repeat" }));
    expect(repeat.mutate).toHaveBeenCalledWith(expect.objectContaining({ tx: saved, every: "monthly", date: "2026-12-21" }), expect.anything());
    expect(create.mutateAsync).toHaveBeenCalledTimes(1);
  });
  it("the repeat choices take the focus, and a yearly repeat that fails names the year", async () => {
    api.useCreateTransaction.mockReturnValue(mutation(vi.fn(async () => tx({ id: "new" }))));
    api.useSetRepeat.mockReturnValue(mutation(vi.fn(async () => { throw new Error("offline"); })));
    show(<Transactions />);
    type("Amount", "10");
    type("What was it?", "Domain");
    fireEvent.click(screen.getByRole("button", { name: "Doesn't repeat" }));
    expect(document.activeElement).toBe(screen.getByRole("radio", { name: /^Doesn't repeat/ }));
    fireEvent.click(screen.getByRole("radio", { name: /^Every year/ }));
    fireEvent.click(screen.getByRole("button", { name: "Add expense" }));
    expect((await screen.findByRole("alert")).textContent).toMatch(/Yearly repeat didn't start.*21 Dec 2027/);
  });
  it("a past month says whose budget it uses, or that there was none yet", () => {
    show(<Transactions />, "/transactions?month=2026-11");
    expect(screen.getByText("Compared with the budget you had in November.")).toBeTruthy();
    cleanup();
    const plan = [{ startsOn: "2026-12-05", settings, alreadySpent: 0 }];
    api.useBudget.mockImplementation((day?: string) => ok(day ? { ...budgetData(settings, plan), ...budgetOn(plan, [], day) } : budgetData(settings, plan)));
    show(<Transactions />, "/transactions?month=2026-11");
    expect(screen.getByText("Your budget hadn't started yet.")).toBeTruthy();
    api.useBudget.mockReset();
  });
  it("keeps an unsaved edit as a draft on its row", () => {
    show(<Transactions />);
    fireEvent.click(row(/^Uber/));
    expect(screen.queryByText("Edited · not saved")).toBeNull();
    fireEvent.change(title(), { target: { value: "Uber home" } });
    expect(screen.getByText("Edited · not saved")).toBeTruthy();
    fireEvent.keyDown(title(), { key: "Escape" });
    fireEvent.click(row(/^Uber.*Draft/));
    expect(title().value).toBe("Uber home");
    fireEvent.change(title(), { target: { value: "Uber" } }); // typed back: nothing left to save
    expect(screen.queryByText("Edited · not saved")).toBeNull();
  });
  it("looks back at a past month, and adds into it", async () => {
    const create = mutation(vi.fn(async () => tx({ id: "new" })));
    api.useCreateTransaction.mockReturnValue(create);
    show(<Transactions />, "/transactions?month=2026-11");
    expect(screen.getByText("You're looking back at November 2026.")).toBeTruthy();
    expect(api.useBudget).toHaveBeenCalledWith("2026-11-30");
    type("Amount", "10");
    type("What was it?", "Old bill");
    fireEvent.click(screen.getByRole("button", { name: "Add expense" }));
    await waitFor(() => expect(create.mutateAsync).toHaveBeenCalledWith(expect.objectContaining({ occurredAt: expect.stringMatching(/^2026-11-(29|30)T/) })));
    fireEvent.keyDown(document.body, { key: "t" });
    expect(screen.queryByText("You're looking back at November 2026.")).toBeNull();
  });
  it("files a new expense under the real day when midnight passed since the page loaded", async () => {
    const create = mutation(vi.fn(async () => tx({ id: "new" })));
    api.useCreateTransaction.mockReturnValue(create);
    show(<Transactions />);
    vi.setSystemTime(new Date("2026-12-21T18:35:00Z")); // 00:05 on the 22nd in India; the data still says the 21st
    type("Amount", "10");
    type("What was it?", "Late chai");
    fireEvent.click(screen.getByRole("button", { name: "Add expense" }));
    await waitFor(() => expect(create.mutateAsync).toHaveBeenCalledWith(expect.objectContaining({ occurredAt: "2026-12-21T18:35:00.000Z" })));
  });
  it("once the month's money is gone every place says ₹0.00 left, and never “over”", () => {
    const all: SpendEntry[] = [...spends, { amount: 2000000, localDate: "2026-12-21", countsAgainstPocket: true }];
    api.useBudget.mockReturnValue(ok({ ...budgetData(), ...computeBudget(settings, all, "2026-12-21"), spends: all }));
    show(<Transactions />);
    expect(screen.getByRole("link", { name: "₹0.00 left today · using emergency fund" })).toBeTruthy();
    expect(screen.queryByText(/over today/)).toBeNull();
    const side = within(screen.getByRole("complementary", { name: "Summary" }));
    expect(side.getByText("From your emergency fund")).toBeTruthy();
    expect(side.queryByText(/−₹/)).toBeNull();
  });
  it("changing month keeps the add line's type, never brings a saved entry back, and leaves the focus alone", async () => {
    api.useCreateTransaction.mockReturnValue(mutation(vi.fn(async () => tx({ id: "new" }))));
    show(<Transactions />);
    fireEvent.keyDown(window, { key: "k", ctrlKey: true });
    const bar = screen.getByRole("combobox", { name: "Ask or do anything" });
    fireEvent.change(bar, { target: { value: "spent 250 on zomato" } });
    fireEvent.keyDown(bar, { key: "Tab" });
    const amount = () => screen.getByLabelText("Amount") as HTMLInputElement;
    fireEvent.click(screen.getByRole("button", { name: "Add expense" }));
    await waitFor(() => expect(amount().value).toBe(""));
    fireEvent.click(screen.getAllByRole("radio", { name: "Income" })[0]!);
    amount().blur();
    fireEvent.keyDown(document.body, { key: "[" });
    fireEvent.keyDown(document.body, { key: "[" });
    expect(screen.getByText("You're looking back at October 2026.")).toBeTruthy();
    expect(amount().value).toBe("");
    expect(document.activeElement).not.toBe(amount());
    expect(screen.getByRole("button", { name: "Add income" })).toBeTruthy();
    expect((screen.getByLabelText("Date") as HTMLInputElement).value).toBe("2026-10-31");
  });
  it("says which rows aren't pocket money, and what they add up to", () => {
    api.useTransactions.mockReturnValue(ok([tx({}), tx({ id: "r", title: "Flat rent", amount: 2850000, categoryId: "rent" })]));
    api.useCategories.mockReturnValue(ok([{ id: "food", name: "Food", kind: "pocket", color: null, icon: null, monthlyLimit: null }, { id: "rent", name: "Rent", kind: "fixed", color: null, icon: null, monthlyLimit: null }]));
    show(<Transactions />);
    expect(row(/^Flat rent/).textContent).toContain("Rent · Not pocket money");
    expect(row(/^Chai/).textContent).not.toContain("Not pocket money");
    const side = within(screen.getByRole("complementary", { name: "Summary" }));
    expect(side.getByText("Bills, not pocket money").parentElement!.textContent).toContain("₹28,500.00");
  });
  it("explains that extra income doesn't change the daily amount", () => {
    const note = /doesn't change your daily amount/;
    show(<Transactions />);
    expect(screen.queryByText(note)).toBeNull();
    cleanup();
    api.useTransactions.mockReturnValue(ok([tx({ id: "s", title: "Salary", type: "income", amount: 8500000 }), tx({ id: "f", title: "Freelance", type: "income", amount: 100 })]));
    show(<Transactions />);
    expect(screen.getByText(note)).toBeTruthy();
  });
  it("compares income with the budget that applies today, not one waiting for tomorrow", () => {
    const waiting = (monthlySalary: number) => {
      const s = { ...settings, monthlySalary };
      api.useBudget.mockReturnValue(ok(budgetData(s, [{ startsOn: "2000-01-01", settings, alreadySpent: 0 }, { startsOn: "2026-12-22", settings: s, alreadySpent: 0 }])));
      show(<Transactions />);
    };
    waiting(8000000);
    expect(screen.queryByText(/doesn't change your daily amount/)).toBeNull();
    cleanup();
    api.useTransactions.mockReturnValue(ok([tx({ id: "s", title: "Salary", type: "income", amount: 9000000 })]));
    waiting(9500000);
    expect(screen.getByText(/doesn't change your daily amount/)).toBeTruthy();
  });
  it("clicking the guessed category confirms it; clicking it again clears it", async () => {
    const create = mutation(vi.fn(async () => tx({ id: "new" })));
    api.useCreateTransaction.mockReturnValue(create);
    show(<Transactions />);
    type("Amount", "10");
    type("What was it?", "Zomato");
    fireEvent.click(screen.getByRole("button", { name: "Category: Food" }));
    fireEvent.click(screen.getByRole("radio", { name: "Food" }));
    expect(screen.getByRole("button", { name: "Category: Food" })).toBeTruthy();
    fireEvent.click(screen.getByRole("radio", { name: "Food" }));
    expect(screen.getByRole("button", { name: "Category: none" })).toBeTruthy();
  });
  it("moves the focus into the editor, back to the row on Esc, and to the next row after a delete", async () => {
    show(<Transactions />);
    fireEvent.click(row(/^Chai/));
    const editor = screen.getByRole("complementary", { name: "Edit transaction" });
    expect(editor.contains(document.activeElement)).toBe(true);
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    await waitFor(() => expect(document.activeElement).toBe(row(/^Chai/)));
    fireEvent.click(row(/^Chai/));
    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    await waitFor(() => expect(document.activeElement).toBe(row(/^Uber/)));
    await screen.findByRole("button", { name: /Undo/ });
  });
  it("privacy covers the amount in the Undo message and in the command bar", async () => {
    show(<Transactions />);
    fireEvent.click(row(/^Uber/));
    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    const toast = (await screen.findByRole("button", { name: /Undo/ })).parentElement!;
    expect([...toast.querySelectorAll(".amt")].some((e) => e.textContent === "₹350.00")).toBe(true);
    const bar = screen.getByRole("combobox", { name: "Ask or do anything" });
    fireEvent.change(bar, { target: { value: "uber" } });
    const hit = screen.getByRole("option", { name: /Uber/ });
    expect(hit.querySelector(".amt")!.textContent).toBe("−₹350.00");
  });
  it("says so when a new entry is hidden by a filter", async () => {
    const saved = tx({ id: "new", title: "Chai & samosa" });
    api.useCreateTransaction.mockReturnValue(mutation(vi.fn(async () => saved)));
    show(<Transactions />);
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "uber" } });
    type("Amount", "70");
    type("What was it?", "Chai & samosa");
    fireEvent.click(screen.getByRole("button", { name: "Add expense" }));
    const note = await screen.findByText(/“Chai & samosa” is saved, but your filters hide it/);
    fireEvent.click(within(note.parentElement!).getByRole("button", { name: "Clear filters" }));
    expect(screen.queryByText(/your filters hide it/)).toBeNull();
    expect(row(/^Chai/)).toBeTruthy();
  });
  it("says where a transaction went when its new date is in another month", async () => {
    api.useUpdateTransaction.mockReturnValue(mutation(vi.fn(async () => tx({ id: "t2", title: "Uber", localDate: "2026-11-30", occurredAt: "2026-11-30T05:50:00Z" }))));
    show(<Transactions />);
    fireEvent.click(row(/^Uber/));
    fireEvent.change(title(), { target: { value: "Uber " + "x" } });
    fireEvent.click(screen.getByRole("button", { name: /Save changes/ }));
    expect(await screen.findByText("“Uber” is in November 2026.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Show November" }));
    expect(screen.getByText("You're looking back at November 2026.")).toBeTruthy();
  });
  it("keeps an unsaved edit when you leave the page and come back", () => {
    const page = (on: boolean) => <PrefsProvider><RowDraftsProvider><MemoryRouter>{on && <Transactions />}</MemoryRouter></RowDraftsProvider></PrefsProvider>;
    const { rerender } = render(page(true));
    fireEvent.click(row(/^Uber/));
    fireEvent.change(title(), { target: { value: "Uber home" } });
    rerender(page(false));
    rerender(page(true));
    expect(row(/^Uber.*Draft/)).toBeTruthy();
  });
  it("tells an amount that is too large from one that is missing", () => {
    show(<Transactions />);
    type("Amount", "99999999999");
    type("What was it?", "House");
    fireEvent.click(screen.getByRole("button", { name: "Add expense" }));
    expect(screen.getByRole("alert").textContent).toMatch(/too large/);
  });
  it("a list already on screen stays when a refresh fails", () => {
    const failed = (d: unknown) => ({ ...ok(d), isError: true, error: new Error("Failed to fetch") });
    api.useBudget.mockReturnValue(failed(budgetData()));
    api.useTransactions.mockReturnValue(failed([tx({ title: "Uber" })]));
    show(<Transactions />);
    expect(row(/^Uber/)).toBeTruthy();
    cleanup();
    show(<Home />, "/");
    expect(screen.queryByText(/Couldn't load/)).toBeNull();
  });
  it("trying a failed save again sends the same id, and the next entry gets a new one", async () => {
    const sent: { id?: string }[] = [];
    let fails = true;
    api.useCreateTransaction.mockReturnValue(mutation(vi.fn(async (...a: unknown[]) => { sent.push(a[0] as object); if (fails) throw new Error("Failed to fetch"); return tx({ id: "new" }); }) as never));
    show(<Transactions />);
    const add = async (n: number) => { fireEvent.click(screen.getByRole("button", { name: "Add expense" })); await waitFor(() => expect(sent).toHaveLength(n)); };
    type("Amount", "10"); type("What was it?", "Tea");
    await add(1);
    fails = false;
    await add(2);
    await waitFor(() => expect((screen.getByLabelText("Amount") as HTMLInputElement).value).toBe(""));
    type("Amount", "10"); type("What was it?", "Tea");
    await add(3);
    expect(sent[0]!.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(sent[1]!.id).toBe(sent[0]!.id);
    expect(sent[2]!.id).not.toBe(sent[0]!.id);
  });
  it("the next entry can be typed while one is being saved, and a failure doesn't mix the two", async () => {
    let fail: (e: Error) => void = () => {};
    api.useCreateTransaction.mockReturnValue({ ...mutation(vi.fn(() => new Promise((_, no) => { fail = no; }))), isError: true, error: new ApiError("", { status: 0 }) });
    show(<Transactions />);
    const value = (label: string) => (screen.getByLabelText(label) as HTMLInputElement).value;
    type("Amount", "10"); type("What was it?", "Tea");
    fireEvent.click(screen.getByRole("button", { name: "Add expense" }));
    type("Amount", "250"); type("What was it?", "Lunch");
    await act(async () => fail(new ApiError("", { status: 0 })));
    expect([value("Amount"), value("What was it?")]).toEqual(["250", "Lunch"]);
    expect(screen.getByText(/No answer came back/).textContent).toContain("Tea");
    fireEvent.click(screen.getByRole("button", { name: "Bring it back" }));
    expect([value("Amount"), value("What was it?")]).toEqual(["10", "Tea"]);
  });
  it("keeps what was typed in the panel while an edit was being saved", async () => {
    let done = () => {};
    api.useUpdateTransaction.mockReturnValue(mutation(vi.fn(() => new Promise((yes) => { done = () => yes(tx({ id: "t2", title: "Uber", amount: 35000, categoryId: null, notes: "airport" })); }))));
    show(<Transactions />);
    fireEvent.click(row(/^Uber/));
    const note = () => screen.getByLabelText(/^Notes/) as HTMLInputElement;
    fireEvent.change(note(), { target: { value: "airport" } });
    fireEvent.click(screen.getByRole("button", { name: /^Save/ }));
    fireEvent.change(note(), { target: { value: "airport and back" } });
    await act(async () => done());
    expect(note().value).toBe("airport and back");
  });
  it("goes back to today's date after an entry for an earlier day", async () => {
    api.useCreateTransaction.mockReturnValue(mutation(vi.fn(async () => tx({ id: "new" }))));
    show(<Transactions />);
    type("Date", "2026-12-10"); type("Amount", "5"); type("What was it?", "Tea");
    fireEvent.click(screen.getByRole("button", { name: "Add expense" }));
    await waitFor(() => expect((screen.getByLabelText("Amount") as HTMLInputElement).value).toBe(""));
    expect((screen.getByLabelText("Date") as HTMLInputElement).value).toBe("2026-12-21");
  });
  it("Undo is still there on another page", async () => {
    const restore = mutation();
    api.useRestoreTransaction.mockReturnValue(restore);
    const Go = () => { const navigate = useNavigate(); return <button type="button" onClick={() => navigate("/")}>leave</button>; };
    show(<><Go /><Routes><Route path="/transactions" element={<Transactions />} /><Route path="/" element={<p>elsewhere</p>} /></Routes></>);
    fireEvent.click(row(/^Uber/));
    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    await screen.findByRole("button", { name: /Undo/ });
    fireEvent.click(screen.getByRole("button", { name: "leave" }));
    expect(screen.getByText("elsewhere")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Undo/ }));
    await waitFor(() => expect(restore.mutateAsync).toHaveBeenCalledWith("t2"));
    await waitFor(() => expect(screen.queryByRole("button", { name: /Undo/ })).toBeNull());
  });
  it("Z undoes even when the deleted row was the only one showing", async () => {
    const restore = mutation();
    api.useRestoreTransaction.mockReturnValue(restore);
    show(<Transactions />);
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "uber" } });
    fireEvent.click(row(/^Uber/));
    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    await screen.findByRole("button", { name: /Undo/ });
    await waitFor(() => expect(document.activeElement?.id).toBe("transactions"));
    fireEvent.keyDown(document.activeElement!, { key: "z" });
    expect(restore.mutateAsync).toHaveBeenCalledWith("t2");
  });
  it("Undo says so when the restored row is hidden by a filter", async () => {
    show(<Transactions />);
    fireEvent.click(row(/^Uber/));
    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    const undo = await screen.findByRole("button", { name: /Undo/ });
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "chai" } });
    fireEvent.click(undo);
    expect(await screen.findByText(/“Uber” is saved, but your filters hide it/)).toBeTruthy();
  });
  it("doesn't mention filters chosen after the entry was already seen", async () => {
    api.useCreateTransaction.mockReturnValue(mutation(vi.fn(async () => tx({ id: "new" }))));
    show(<Transactions />);
    type("Amount", "10"); type("What was it?", "Tea");
    fireEvent.click(screen.getByRole("button", { name: "Add expense" }));
    await waitFor(() => expect((screen.getByLabelText("Amount") as HTMLInputElement).value).toBe(""));
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "uber" } });
    expect(screen.queryByText(/your filters hide it/)).toBeNull();
  });
  it("keeps the unsaved edit when a delete fails", async () => {
    api.useDeleteTransaction.mockReturnValue(mutation(vi.fn(async () => { throw new Error("nope"); })));
    show(<Transactions />);
    fireEvent.click(row(/^Uber/));
    fireEvent.change(title(), { target: { value: "Uber home" } });
    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    await waitFor(() => expect(row(/^Uber.*Draft/)).toBeTruthy());
  });
  it("on a phone the sheet closes when the entry moved to another month, so the message can be read", async () => {
    screenIs(false);
    api.useUpdateTransaction.mockReturnValue(mutation(vi.fn(async () => tx({ id: "t2", title: "Uber", localDate: "2026-11-30", occurredAt: "2026-11-30T05:50:00Z" }))));
    show(<Transactions />);
    fireEvent.click(row(/^Uber/));
    expect(screen.getByRole("dialog")).toBeTruthy();
    fireEvent.change(title(), { target: { value: "Uber x" } });
    fireEvent.click(screen.getByRole("button", { name: /Save changes/ }));
    expect(await screen.findByText("“Uber” is in November 2026.")).toBeTruthy();
    expect(screen.queryByRole("dialog")).toBeNull();
  });
  it("a delete that fails leaves the earlier Undo usable", async () => {
    const restore = mutation();
    api.useRestoreTransaction.mockReturnValue(restore);
    api.useDeleteTransaction.mockReturnValue(mutation(vi.fn().mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error("nope"))));
    show(<Transactions />);
    for (const name of [/^Uber/, /^Chai/]) {
      fireEvent.click(row(name));
      fireEvent.click(screen.getByRole("button", { name: "Delete" }));
      await screen.findByRole("button", { name: /Undo/ });
    }
    await waitFor(() => expect(screen.getByText(/Deleted “Uber”/)).toBeTruthy());
    fireEvent.click(screen.getByRole("button", { name: /Undo/ }));
    expect(restore.mutateAsync).toHaveBeenCalledWith("t2");
  });
  it("an empty past month shows no totals anywhere, and a long title is shortened in the message", async () => {
    api.useTransactions.mockReturnValue(ok([]));
    show(<Transactions />, "/transactions?month=2026-05");
    expect(screen.queryByText(/^Spent/)).toBeNull();
    expect(screen.getByText(/0 transactions/)).toBeTruthy();
    cleanup();
    api.useCreateTransaction.mockReturnValue(mutation(vi.fn(async () => tx({ id: "new", title: "x".repeat(107), localDate: "2026-11-30" }))));
    show(<Transactions />);
    type("Amount", "10"); type("What was it?", "Tea");
    fireEvent.click(screen.getByRole("button", { name: "Add expense" }));
    expect((await screen.findByText(/is in November 2026/)).textContent!.length).toBeLessThan(70);
  });
  it("explains a refused comma", () => {
    show(<Transactions />);
    type("Amount", "1,50"); type("What was it?", "Tea");
    fireEvent.click(screen.getByRole("button", { name: "Add expense" }));
    expect(screen.getByRole("alert").textContent).toMatch(/Check the comma/);
  });
  it("a failed delete stops being mentioned once you move on", () => {
    const remove = { ...mutation(), isError: true, error: new Error("nope") };
    api.useDeleteTransaction.mockReturnValue(remove);
    show(<Transactions />);
    fireEvent.click(row(/^Uber/));
    expect(remove.reset).toHaveBeenCalled();
  });
  it("won't go to a month that hasn't started", () => {
    show(<Transactions />, "/transactions?month=2027-02");
    expect(screen.getByText("Latest month")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Next month/ })).toBeNull();
  });
  it("a receipt uploads on its own, and a failure never touches the transaction", async () => {
    api.useProfile.mockReturnValue(ok({ timezone: "Asia/Kolkata", currency: "INR", isDemo: false }));
    const set = mutation(vi.fn(async () => { throw new Error("offline"); })), update = mutation();
    api.useSetReceipt.mockReturnValue(set);
    api.useUpdateTransaction.mockReturnValue(update);
    show(<Transactions />);
    fireEvent.click(row(/^Uber/));
    fireEvent.change(screen.getByLabelText("Receipt file"), { target: { files: [new File(["x"], "r.png", { type: "image/png" })] } });
    expect((await screen.findByRole("alert")).textContent).toContain("The transaction is saved without a receipt");
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(set.mutateAsync).toHaveBeenCalledTimes(2));
    fireEvent.change(screen.getByLabelText("Receipt file"), { target: { files: [new File(["x"], "r.exe", { type: "application/x-msdownload" })] } });
    expect((await screen.findByRole("alert")).textContent).toContain("Use a photo");
    expect(set.mutateAsync).toHaveBeenCalledTimes(2);
    expect(update.mutateAsync).not.toHaveBeenCalled();
  });
});

describe("Milky Way", () => {
  it("comes closer with two fingers or the keyboard, and goes back", () => {
    show(<Home />, "/");
    fireEvent.click(screen.getByRole("radio", { name: "Milky Way" }));
    const scene = screen.getByRole("group", { name: /Milky Way/ }), zoom = () => Number(scene.style.getPropertyValue("--zoom"));
    const at = (type: string, pointerId: number, clientX: number) => fireEvent(scene, Object.assign(new MouseEvent(type, { bubbles: true, clientX, clientY: 0 }), { pointerId }));
    at("pointerdown", 1, 100); at("pointerdown", 2, 200);
    at("pointermove", 2, 300);
    expect(zoom()).toBeCloseTo(2);
    at("pointermove", 2, 900);
    expect(zoom()).toBe(2.5);
    at("pointerup", 2, 900); at("pointerup", 1, 100);
    fireEvent.click(screen.getByRole("button", { name: "Back to full view" }));
    expect(zoom()).toBe(1);
    fireEvent.keyDown(scene, { key: "+" });
    expect(zoom()).toBeCloseTo(1.25);
    fireEvent.keyDown(scene, { key: "0" });
    expect(zoom()).toBe(1);
  });
  it("is one switch away on Home, stays chosen, and a planet opens its amount and transactions", () => {
    show(<Home />, "/");
    expect(screen.queryByRole("group", { name: /Milky Way/ })).toBeNull();
    fireEvent.click(screen.getByRole("radio", { name: "Milky Way" }));
    expect(JSON.parse(localStorage.getItem("financetask.prefs")!).hero).toBe("galaxy");
    const sky = within(screen.getByRole("group", { name: /Milky Way/ }));
    fireEvent.click(sky.getByRole("button", { name: "Food, ₹70, 87% of ₹80 · near limit, on 1 day" }));
    expect(screen.getByRole("link", { name: "See Food transactions" }).getAttribute("href")).toBe("/transactions?category=food");
  });
  it("puts the category closest to its limit nearest the centre, whatever its size", () => {
    const c = (id: string, amount: number, limit: number | null) => ({ id, name: id, color: null, amount, limit });
    const out = planets([c("big", 90000, 900000), c("none", 50000, null), c("tight", 900, 1000)], [], 320, 150);
    expect(out.map((p) => p.id)).toEqual(["tight", "big", "none"]);
    expect(out[0].radius).toBeLessThan(out[2].radius);
    expect(out[1].size).toBeGreaterThan(out[0].size);
  });
});

describe("Settings", () => {
  it("says at once that it is offline, and offers the kept copy where that has the budget", () => {
    const line = vi.spyOn(navigator, "onLine", "get").mockReturnValue(false), time = vi.spyOn(lastCopy, "copyTime").mockReturnValue("9:41 PM");
    try {
      // Still trying: no error yet.
      const trying = { isSuccess: false, isError: false, data: undefined, error: null, refetch: vi.fn() };
      api.useBudget.mockReturnValue(trying);
      api.useProfile.mockReturnValue(trying);
      const settingsAt = (path: string) => show(<Routes><Route path="/settings/:section?" element={<BudgetDraftProvider><Settings /></BudgetDraftProvider>} /></Routes>, path);
      settingsAt("/settings/budget");
      expect(screen.getByText(/^You're offline\./)).toBeTruthy();
      expect(screen.getByRole("button", { name: "Show what loaded at 9:41 PM" })).toBeTruthy();
      cleanup();
      settingsAt("/settings/profile");
      expect(screen.getByText(/^You're offline\./)).toBeTruthy();
      expect(screen.queryByRole("button", { name: /^Show what loaded/ })).toBeNull(); // the copy has no profile
    } finally { line.mockRestore(); time.mockRestore(); }
  });
  const settings_ = (at: string) => show(<BudgetDraftProvider><Routes><Route path="/settings/:section?" element={<Settings />} /></Routes></BudgetDraftProvider>, at);
  const go = (name: RegExp | string) => fireEvent.click(within(screen.getByRole("navigation", { name: "Settings sections" })).getByRole("link", { name }));

  it("phones get a menu, and each section leads back to it", () => {
    settings_("/settings");
    go(/^Fixed costs/);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Fixed costs");
    fireEvent.click(screen.getByRole("link", { name: "Back to Settings" }));
    expect(screen.getByRole("link", { name: /^Data/ })).toBeTruthy();
  });
  it("shows what a new salary changes, keeps it across sections, and saves only on Save", async () => {
    screenIs(true);
    const save = mutation();
    api.useSaveBudget.mockReturnValue(save);
    settings_("/settings");
    fireEvent.change(screen.getByLabelText(/^Salary/), { target: { value: "90,000" } });
    expect(screen.getByText(/was ₹85,000.00/)).toBeTruthy();
    expect(screen.getByText("₹40,300.00")).toBeTruthy();
    go("Fixed costs");
    fireEvent.click(screen.getByRole("button", { name: "Remove Rent" }));
    expect(screen.getByText("Removed · counts until you save")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Add a fixed cost" }));
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Gym" } });
    fireEvent.change(screen.getByLabelText(/^Amount/), { target: { value: "1500" } });
    fireEvent.click(screen.getByRole("button", { name: "Add Gym" }));
    expect(save.mutateAsync).not.toHaveBeenCalled();
    go(/^Budget/);
    expect(screen.getByText("3 unsaved changes")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Save budget" }));
    expect(await screen.findByText(/^Saved at/)).toBeTruthy();
    expect(save.mutateAsync).toHaveBeenCalledWith({ ...settings, salaryDay: 1, monthlySalary: 9000000, fixed: [{ name: "Gym", amount: 150000 }] });
  });
  it("a change starts tomorrow and today stays; a first budget starts today", async () => {
    settings_("/settings/budget");
    const row = (name: string) => screen.getByText(name).parentElement!.textContent;
    fireEvent.change(screen.getByLabelText(/^Salary/), { target: { value: "90000" } });
    expect(row("Pocket money for December · from tomorrow")).toBe("Pocket money for December · from tomorrow₹36,300.00 → ₹40,300.00");
    expect(row("Tomorrow's daily amount")).toBe("Tomorrow's daily amount₹878.00 → ₹1,278.00");
    expect(row("Today")).toBe("Today₹836.36 · unchanged");
    cleanup();
    api.useBudget.mockReturnValue(ok(budgetData({ ...settings, monthlySalary: 0 })));
    settings_("/settings/budget");
    fireEvent.change(screen.getByLabelText(/^Salary/), { target: { value: "85000" } });
    expect(row("Today's amount")).toContain("→ ₹836.36");
    expect(screen.getByText(/Your first budget counts from today/)).toBeTruthy();
  });
  it("says what is paid, partly billed and still due, from this month's payments", () => {
    const costs = { ...settings, fixed: [{ name: "Rent", amount: 2200000, dueDay: 1 }, { name: "Maid", amount: 400000, dueDay: 1 }], variable: [{ name: "Power", amount: 220000 }, { name: "Internet", amount: 100000, dueDay: 28 }] };
    api.useBudget.mockReturnValue(ok(budgetData(costs)));
    api.useCategories.mockReturnValue(ok([{ id: "r", name: "Rent", kind: "fixed" }, { id: "m", name: "Maid", kind: "fixed" }, { id: "p", name: "Power", kind: "variable" }, { id: "i", name: "Internet", kind: "variable" }]));
    api.useTransactions.mockReturnValue(ok([tx({ categoryId: "r", amount: 2200000, localDate: "2026-12-01" }), tx({ id: "t2", categoryId: "p", amount: 144000, localDate: "2026-12-10" }), tx({ id: "t3", categoryId: "m", amount: 400000, reviewStatus: "pending" })]));
    settings_("/settings/costs");
    expect(screen.getAllByRole("listitem").map((l) => l.textContent)).toEqual([expect.stringContaining("Monthly · due 1stPaid 1 Dec"), expect.stringContaining("Was due 1 Dec")]);
    cleanup();
    settings_("/settings/bills");
    expect(screen.getAllByRole("listitem").map((l) => l.textContent)).toEqual([expect.stringContaining("Estimate ₹2,200.00 · ₹1,440.00 billed so far₹760 more expected"), expect.stringContaining("Estimate · due 28thDue 28 Dec")]);
  });
  it("won't save an empty salary, and says when more is already spent than a new budget allows", () => {
    const save = mutation();
    api.useSaveBudget.mockReturnValue(save);
    settings_("/settings/budget");
    fireEvent.change(screen.getByLabelText(/^Salary/), { target: { value: "" } });
    fireEvent.click(screen.getByRole("button", { name: "Save budget" }));
    expect(screen.getByRole("alert").textContent).toContain("Salary: enter an amount above 0");
    expect(save.mutateAsync).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText(/^Salary/), { target: { value: "70000" } });
    // 56,000 - 31,700 = 24,300, and 27,520 is spent
    expect(screen.getByText((_, el) => el?.tagName === "P" && el.textContent === "You've already spent ₹3,220.00 more than this budget has for December.")).toBeTruthy();
  });
  it("a refused save says the old budget still applies; a lost answer doesn't claim to know", async () => {
    for (const [error, sure] of [[Object.assign(new Error("x"), { name: "ApiError", status: 500 }), true], [new Error("Failed to fetch"), false]] as const) {
      api.useSaveBudget.mockReturnValue(mutation(vi.fn(async () => { throw error; })));
      settings_("/settings/budget");
      fireEvent.change(screen.getByLabelText(/^Salary/), { target: { value: "90000" } });
      fireEvent.click(screen.getByRole("button", { name: "Save budget" }));
      expect((await screen.findByRole("alert")).textContent!.includes("Nothing changed. Your old budget still applies.")).toBe(sure);
      cleanup();
    }
  });
  it("one name, one cost; and a cost without a category says it can't tell", () => {
    api.useBudget.mockReturnValue(ok(budgetData({ ...settings, fixed: [{ name: "Rent", amount: 100, dueDay: 1 }, { name: "Gym", amount: 100, dueDay: 20 }] })));
    api.useCategories.mockReturnValue(ok([{ id: "r", name: "Rent", kind: "fixed" }]));
    settings_("/settings/costs");
    expect(screen.getByText("Can't tell if it's paid")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Add a fixed cost" }));
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "power " } });
    fireEvent.change(screen.getByLabelText(/^Amount/), { target: { value: "5" } });
    fireEvent.click(screen.getByRole("button", { name: "Add power" }));
    expect(screen.getByRole("alert").textContent).toBe("You already have a cost with this name");
  });
  it("two saved costs with one name never share a payment", () => {
    api.useBudget.mockReturnValue(ok(budgetData({ ...settings, fixed: [{ name: "Rent", amount: 100, dueDay: 1 }, { name: "Rent", amount: 100, dueDay: 1 }] })));
    api.useCategories.mockReturnValue(ok([{ id: "r", name: "Rent", kind: "fixed" }]));
    api.useTransactions.mockReturnValue(ok([tx({ categoryId: "r", amount: 100, localDate: "2026-12-01" })]));
    settings_("/settings/costs");
    expect(screen.queryByText(/^Paid \d/)).toBeNull();
    expect(screen.getAllByText("Can't tell if it's paid")).toHaveLength(2);
  });
  it("Undo can't bring back a cost whose name was used again", () => {
    settings_("/settings/costs");
    const rents = () => screen.getAllByRole("button", { name: "Edit Rent" }).filter((e) => !(e as HTMLButtonElement).disabled).length;
    const add = (name: string) => {
      fireEvent.click(screen.getByRole("button", { name: "Add a fixed cost" }));
      fireEvent.change(screen.getByLabelText("Name"), { target: { value: name } });
      fireEvent.change(screen.getByLabelText(/^Amount/), { target: { value: "5" } });
      fireEvent.click(screen.getByRole("button", { name: `Add ${name}` }));
    };
    fireEvent.click(screen.getByRole("button", { name: "Remove Rent" }));
    add("Rent");
    fireEvent.click(screen.getByRole("button", { name: "Undo removing Rent" }));
    expect(screen.getByRole("alert").textContent).toBe("You already have a cost with this name. Remove or rename that one first.");
    expect(rents()).toBe(1);
    fireEvent.click(screen.getByRole("button", { name: "Remove Rent" }));
    expect(screen.queryByRole("alert")).toBeNull();
    fireEvent.click(screen.getAllByRole("button", { name: "Undo removing Rent" })[0]);
    expect(rents()).toBe(1);
    // The saved one is back, so the new one with its name can't be.
    fireEvent.click(screen.getByRole("button", { name: "Undo removing Rent" }));
    expect(screen.getByRole("alert").textContent).toContain("You already have a cost with this name");
    expect(rents()).toBe(1);
  });
  it("two costs saved with one name can still be removed and brought back", () => {
    api.useBudget.mockReturnValue(ok(budgetData({ ...settings, fixed: [{ name: "Rent", amount: 100 }, { name: "Rent", amount: 200 }] })));
    settings_("/settings/costs");
    fireEvent.click(screen.getAllByRole("button", { name: "Remove Rent" })[0]);
    fireEvent.click(screen.getByRole("button", { name: "Undo removing Rent" }));
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getAllByRole("button", { name: "Remove Rent" })).toHaveLength(2);
  });
  it("a cost whose due day changed says the old day, not an amount that is the same", () => {
    api.useBudget.mockReturnValue(ok(budgetData({ ...settings, fixed: [{ name: "Rent", amount: 2200000, dueDay: 1 }, { name: "Insurance", amount: 100000, yearly: 1200000, dueDay: 1, dueMonth: 3 }, { name: "Gym", amount: 100 }] })));
    settings_("/settings/costs");
    const change = (name: string, label: string | RegExp, value: string) => {
      fireEvent.click(screen.getByRole("button", { name: `Edit ${name}` }));
      fireEvent.change(screen.getByLabelText(label), { target: { value } });
      fireEvent.click(screen.getByRole("button", { name: /^Update/ }));
    };
    const row = (name: string) => screen.getByRole("button", { name: `Edit ${name}` }).textContent;
    change("Rent", "Due day", "5");
    expect(row("Rent")).toContain("● Changed · due 5th, was 1st₹22,000.00");
    change("Insurance", "Due day", "10");
    expect(row("Insurance")).toContain("● Changed · due 10 Mar, was 1 Mar");
    change("Gym", "Due day", "3");
    expect(row("Gym")).toContain("● Changed · due 3rd, was no fixed day");
    change("Rent", "Due day", "");
    expect(row("Rent")).toContain("● Changed · no fixed due day, was 1st");
    change("Rent", "Due day", "5");
    change("Rent", /^Amount a month/, "23000");
    expect(row("Rent")).toContain("● Changed · was ₹22,000.00 · due 5th, was 1st");
  });
  it("adds a yearly cost as a twelfth each month, and saves the salary day", async () => {
    const save = mutation();
    api.useSaveBudget.mockReturnValue(save);
    screenIs(true);
    settings_("/settings/costs");
    fireEvent.click(screen.getByRole("button", { name: "Add a fixed cost" }));
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Bike insurance" } });
    fireEvent.change(screen.getByLabelText(/^Amount/), { target: { value: "2400" } });
    fireEvent.change(screen.getByLabelText("Repeats"), { target: { value: "yearly" } });
    fireEvent.change(screen.getByLabelText("Due month"), { target: { value: "2" } });
    fireEvent.change(screen.getByLabelText("Due day"), { target: { value: "23" } });
    fireEvent.click(screen.getByRole("button", { name: "Add · about ₹200 a month" }));
    go(/^Budget/);
    fireEvent.change(screen.getByLabelText(/^Credited on/), { target: { value: "5" } });
    expect(screen.getByText("2 unsaved changes")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Save budget" }));
    expect(await screen.findByText(/^Saved at/)).toBeTruthy();
    expect(save.mutateAsync).toHaveBeenCalledWith({ ...settings, salaryDay: 5, fixed: [...settings.fixed, { name: "Bike insurance", amount: 20000, yearly: 240000, dueDay: 23, dueMonth: 2 }] });
  });
  it("keeps the edits when saving fails, and Discard brings the saved numbers back", async () => {
    api.useSaveBudget.mockReturnValue(mutation(vi.fn(async () => { throw new Error("network down"); })));
    settings_("/settings/budget");
    const salary = () => screen.getByLabelText<HTMLInputElement>(/^Salary/);
    fireEvent.change(salary(), { target: { value: "9x" } });
    fireEvent.click(screen.getByRole("button", { name: "Save budget" }));
    expect(screen.getByRole("alert").textContent).toContain("Salary: enter an amount");
    fireEvent.change(salary(), { target: { value: "90000" } });
    fireEvent.click(screen.getByRole("button", { name: "Save budget" }));
    expect((await screen.findByRole("alert")).textContent).toContain("network down");
    expect(salary().value).toBe("90000");
    fireEvent.click(screen.getByRole("button", { name: "Discard edits" }));
    expect(salary().value).toBe("85000");
    expect(screen.queryByText(/unsaved/)).toBeNull();
  });
  it("a cost with a misplaced comma is told so, and the bills hint names categories you have", () => {
    api.useCategories.mockReturnValue(ok([{ id: "e", name: "Electricity", kind: "variable" }, { id: "i", name: "Internet", kind: "variable" }, { id: "b", name: "Bills", kind: "pocket" }]));
    settings_("/settings/bills");
    expect(screen.getByText(/filed under Electricity or Internet/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Edit Power" }));
    fireEvent.change(screen.getByLabelText(/^Estimate/), { target: { value: "23,50" } });
    fireEvent.click(screen.getByRole("button", { name: "Update" }));
    expect(screen.getByRole("alert").textContent).toMatch(/^Check the comma/);
  });
  it("turns a savings percentage into the same amount", () => {
    settings_("/settings/budget");
    fireEvent.change(screen.getByLabelText("Savings unit"), { target: { value: "amount" } });
    expect(screen.getByLabelText<HTMLInputElement>("Savings").value).toBe("17000");
  });
  it("shows before and after for a new currency, and changes it only once confirmed", () => {
    const save = mutation();
    api.useSaveProfile.mockReturnValue(save);
    settings_("/settings/prefs");
    fireEvent.change(screen.getByLabelText(/^Currency symbol/), { target: { value: "USD" } });
    expect(screen.getByText("$85,000.00")).toBeTruthy();
    expect(save.mutate).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Show amounts with $" }));
    expect(save.mutate).toHaveBeenCalledWith(expect.objectContaining({ currency: "USD" }), expect.anything());
  });
  it("the demo can't change its password, export, or sign everyone out", () => {
    settings_("/settings/security");
    expect(screen.getByRole<HTMLButtonElement>("button", { name: "Change password" }).disabled).toBe(true);
    fireEvent.click(screen.getByRole("link", { name: /^Signed-in devices/ }));
    expect(screen.queryByRole("button", { name: "Sign out everywhere" })).toBeNull();
    cleanup();
    settings_("/settings/data");
    expect(screen.getByRole<HTMLButtonElement>("button", { name: /^All transactions/ }).disabled).toBe(true);
  });
  it("a new password needs 10 characters and can't be the email", () => {
    expect(goodPassword("nine char", "a@b.co")).toBe(false);
    expect(goodPassword("Aarav@mail.com", "aarav@mail.com")).toBe(false);
    expect(goodPassword("a long phrase", "aarav@mail.com")).toBe(true);
  });
});

describe("helpers", () => {
  it("toCsv quotes cells and defuses formulas, but leaves numbers alone", () => {
    expect(toCsv([{ a: '=1+1', b: 'say "hi"', c: -5, d: null }])).toBe('"a","b","c","d"\r\n"\'=1+1","say ""hi""","-5",""');
  });
  it("parseAmount takes only positive amounts with up to 2 decimals", () => {
    expect(["250", "1,250.50", "0.01"].map(parseAmount)).toEqual([25000, 125050, 1]);
    expect(["", "0", "-5", "1.234", "abc", "1e5", "1,2,3", "1,50"].every((t) => parseAmount(t) === null)).toBe(true);
    expect(["₹250", "Rs 250", "1.", ".5"].map(parseAmount)).toEqual([25000, 25000, 100, 50]);
    expect(["1,00,000", "100,000", "12,34,567.5"].map(parseAmount)).toEqual([10000000, 10000000, 123456750]);
  });
  it("groupByDay leaves rows awaiting review out of the total", () => {
    expect(groupByDay([tx({}), tx({ id: "p", amount: 999, reviewStatus: "pending" })])).toMatchObject([{ total: -7000, items: [{}, {}] }]);
  });
  it("parseBudget names the field that is wrong", () => {
    const f = { salary: "85,000", fixed: [{ key: "1", name: "Rent", amount: "x" }], variable: [], mode: "percent" as const, savings: "20", emergency: "" };
    expect(() => parseBudget(f)).toThrow(/^Rent:/);
    expect(parseBudget({ ...f, fixed: [{ key: "1", name: "", amount: "" }] })).toMatchObject({ monthlySalary: 8500000, fixed: [], emergencyFund: 0 });
    expect(() => parseBudget({ ...f, fixed: [], savings: "120" })).toThrow(/0 to 100/);
  });
  it("the budget reads amounts as every other form does", () => {
    const f = { salary: "₹90,000", fixed: [], variable: [], mode: "amount" as const, savings: "Rs 2600", emergency: "0" };
    expect(parseBudget(f)).toMatchObject({ monthlySalary: 9000000, savings: { mode: "amount", value: 260000 }, emergencyFund: 0 });
    for (const [text, paise] of [["₹2,600", 260000], ["Rs 2600", 260000], ["2600.", 260000], [".5", 50]] as const) {
      expect(parseBudget({ ...f, fixed: [{ key: "1", name: "Rent", amount: text }] }).fixed).toEqual([{ name: "Rent", amount: paise }]);
    }
    for (const salary of ["1,50", "90,00"]) expect(() => parseBudget({ ...f, salary })).toThrow(/^Salary: check the comma/);
  });
  it("greets by the profile's clock and tints the aurora by the hour", () => {
    expect(greeting(new Date("2026-12-21T13:00:00Z"), "Asia/Kolkata")).toBe("Good evening");
    expect([4, 6, 12, 18, 22].map(timeOfDay)).toEqual(["night", "dawn", "day", "dusk", "night"]);
  });
});
