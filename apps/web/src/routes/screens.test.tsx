import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { computeBudget, greeting, groupByDay, monthTimeline, parseAmount, timeOfDay, type BudgetSettings, type SpendEntry } from "@financetask/core";
import type { Transaction } from "@financetask/api";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Home } from "./Home";
import { Settings } from "./Settings";
import { BudgetDraftProvider } from "../lib/budgetDraft";
import { parseBudget } from "../lib/budgetForm";
import { goodPassword } from "../lib/password";
import { Transactions } from "./Transactions";
import { PrefsProvider } from "../lib/prefs";
import { planets } from "../ui/galaxy";
import { toCsv } from "../lib/csv";

const api = vi.hoisted(() => ({
  useBudget: vi.fn(), useProfile: vi.fn(), useTransactions: vi.fn(), useCategories: vi.fn(), useOpenTasks: vi.fn(),
  useCompleteTask: vi.fn(), useCreateTransaction: vi.fn(), useUpdateTransaction: vi.fn(), useDeleteTransaction: vi.fn(), useRestoreTransaction: vi.fn(),
  useSetReceipt: vi.fn(), useSetRepeat: vi.fn(), useRepeats: vi.fn(), useApiClient: vi.fn(() => ({})), useSaveBudget: vi.fn(), useSaveProfile: vi.fn(),
  signOutEverywhere: vi.fn(), exportRows: vi.fn(),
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
const budgetData = (s = settings) => ({
  ...computeBudget(s, spends, "2026-12-21"), currency: "INR", timezone: "Asia/Kolkata", today: "2026-12-21",
  timeline: monthTimeline(s, spends, "2026-12-21"), settings: s, spends,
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
  api.useOpenTasks.mockReturnValue(ok([{ id: "k", title: "Pay electricity bill", status: "todo", priority: "high", dueAt: "2026-12-21T12:30:00Z" }]));
  for (const h of [api.useCompleteTask, api.useCreateTransaction, api.useUpdateTransaction, api.useDeleteTransaction, api.useRestoreTransaction, api.useSetReceipt, api.useSetRepeat, api.useSaveBudget, api.useSaveProfile]) h.mockReturnValue(mutation());
});
afterEach(() => { cleanup(); vi.useRealTimers(); localStorage.clear(); });
const show = (ui: React.ReactElement, at = "/transactions") => render(<PrefsProvider><MemoryRouter initialEntries={[at]}>{ui}</MemoryRouter></PrefsProvider>);

describe("Home", () => {
  /** A sentence whose amounts sit in their own spans. */
  const sentence = (text: string) => screen.getByText((_, el) => el?.tagName === "P" && el.textContent === text);
  const back = (days: number) => { for (let i = 0; i < days; i++) fireEvent.keyDown(screen.getByRole("slider"), { key: "ArrowLeft" }); };
  it("shows today's allowance, what tomorrow gets, and the near-limit category", () => {
    show(<Home />);
    expect(screen.getByTestId("hero-remaining").textContent).toBe("₹416.36");
    expect(screen.getByText("↗ Stop here and tomorrow rises to ₹878")).toBeTruthy();
    expect(screen.getByText(/88% of ₹80 · near limit/)).toBeTruthy();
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
  it("welcomes a new user with the four steps and no amount anywhere", () => {
    screenIs(true);
    api.useBudget.mockReturnValue(ok(budgetData({ ...settings, monthlySalary: 0 })));
    show(<Home />, "/");
    expect(screen.getByRole("heading", { name: "Let's find what you can spend each day" })).toBeTruthy();
    expect(screen.getByText("Welcome, Aarav")).toBeTruthy();
    expect(within(screen.getByRole("list", { name: "Budget setup" })).getAllByRole("listitem")).toHaveLength(4);
    expect(screen.getByRole("link", { name: /^Set up my budget/ }).getAttribute("href")).toBe("/settings/budget");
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

describe("Desktop", () => {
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
    fireEvent.keyDown(bar, { key: "Enter" });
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
    expect(repeat.mutate).toHaveBeenCalledWith(expect.objectContaining({ tx: saved, on: true, date: "2026-12-21" }), expect.anything());
    expect(create.mutateAsync).toHaveBeenCalledTimes(1);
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
  it("won't go to a month that hasn't started", () => {
    show(<Transactions />, "/transactions?month=2027-02");
    expect(screen.getByText("Latest month")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Next month/ })).toBeNull();
  });
  it("a receipt uploads on its own, and a failure never touches the transaction", async () => {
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
  it("is one switch away on Home, stays chosen, and a planet opens its amount and transactions", () => {
    show(<Home />, "/");
    expect(screen.queryByRole("group", { name: /Milky Way/ })).toBeNull();
    fireEvent.click(screen.getByRole("radio", { name: "Milky Way" }));
    expect(JSON.parse(localStorage.getItem("financetask.prefs")!).hero).toBe("galaxy");
    const sky = within(screen.getByRole("group", { name: /Milky Way/ }));
    fireEvent.click(sky.getByRole("button", { name: "Food, ₹70, 88% of ₹80 · near limit, on 1 day" }));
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
    expect(save.mutateAsync).toHaveBeenCalledWith({ ...settings, monthlySalary: 9000000, fixed: [{ name: "Gym", amount: 150000 }] });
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
    expect(["", "0", "-5", "1.234", "abc", "1e5"].map(parseAmount)).toEqual([null, null, null, null, null, null]);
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
  it("greets by the profile's clock and tints the aurora by the hour", () => {
    expect(greeting(new Date("2026-12-21T13:00:00Z"), "Asia/Kolkata")).toBe("Good evening");
    expect([4, 6, 12, 18, 22].map(timeOfDay)).toEqual(["night", "dawn", "day", "dusk", "night"]);
  });
});
