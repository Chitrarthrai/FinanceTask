import { computeBudget, monthTimeline, type BudgetSettings, type SpendEntry } from "@financetask/core";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { LoginScreen } from "./LoginScreen";
import { Appearance, AppState, Text } from "react-native";
import { LockGate } from "../ui/LockGate";
import { setAccent, setTheme } from "../lib/prefs";
import { MainScreen } from "./MainScreen";

let mockAi = false;
jest.mock("../lib/ai", () => ({ aiOn: () => mockAi, toBase64: () => "eA==" }));
const mockEntry: { run?: (e: object) => void } = {};
jest.mock("../lib/entry", () => ({ useEntry: (run: (e: object) => void) => { mockEntry.run = run; } }));
jest.mock("../lib/reminders", () => ({ plan: () => [], planReminders: async () => undefined, turnOnReminders: async () => { jest.requireActual("../lib/prefs").setRemindersOn(true); return null; } }));
jest.mock("expo-screen-capture", () => ({ preventScreenCaptureAsync: async () => undefined, allowScreenCaptureAsync: async () => undefined }));
const mockLock = { success: true, level: 3 };
jest.mock("expo-local-authentication", () => ({ SecurityLevel: { NONE: 0 }, getEnrolledLevelAsync: async () => mockLock.level, authenticateAsync: async () => ({ success: mockLock.success }) }));
const mockStore: Record<string, string> = {};
jest.mock("expo-secure-store", () => ({ getItemAsync: async (k: string) => mockStore[k] ?? null, setItemAsync: async (k: string, v: string) => { mockStore[k] = v; }, deleteItemAsync: async (k: string) => { delete mockStore[k]; } }));

const mockApi: Record<string, jest.Mock> = {};
const mockPick = { date: "2026-12-20", time: "20:42" };
jest.mock("../lib/pickDate", () => ({ pickDate: async () => mockPick.date, pickTime: async () => mockPick.time }));
jest.mock("expo-file-system", () => jest.requireActual("../lib/files.mock"));
const mockShared: [string, string][] = [];
jest.mock("../lib/share", () => ({ shareCsv: async (n: string, t: string) => { mockShared.push([n, t]); }, sharePdf: async (n: string, t: string) => { mockShared.push([n, t]); }, reportHtml: (t: string) => t, exportEverything: async () => 3 }));
jest.mock("../lib/picture", () => ({ pickPicture: async () => ({ type: "image/jpeg", size: 3, data: new ArrayBuffer(3) }), toUri: async () => "data:," }));
jest.mock("@financetask/api", () => ({
  ...["useAssistant", "useNotDone", "useTasksDue", "useYear", "useFirstLogged", "useCategoryCount", "useDeleteCategory", "useSearchTransactions", "useRepeats", "useChangeRepeat", "useSetRepeat", "useAvatar", "useSaveAvatar", "useSetReceipt", "useBudget", "useProfile", "useTransactions", "useCategories", "useOpenTasks", "useCompleteTask", "useCreateTransaction", "useUpdateTransaction", "useDeleteTransaction", "useRestoreTransaction", "useTasks", "useUpdateTask", "useCreateTask", "useDeleteTask", "useSaveProfile", "useWaiting", "usePayees", "useTwins", "useDecide", "useUndecide", "useNotes", "useSaveNote", "useDeleteNote", "useSaveBudget", "useSaveCategory"].reduce(
    (all, name) => ({ ...all, [name]: (...args: unknown[]) => mockApi[name](...args) }), {}),
  useApiClient: () => ({}),
  ...["changePassword", "deleteAccount", "signIn", "signUp", "requestPasswordReset", "resendConfirmation"].reduce((all, name) => ({ ...all, [name]: (...args: unknown[]) => mockApi[name](...args) }), {}),
  ApiError: class extends Error {},
  categoryUse: () => [{ category: { id: "food", name: "Food", kind: "pocket", color: "#F97316", icon: "bowl", monthlyLimit: 8000 }, kind: "pocket", spent: 7000, count: 1, planned: 8000, lines: [], payments: [] }],
  reportLines: () => [{ name: "Fixed costs", planned: 2850000, actual: 2850000, diff: "—" }],
  topShop: () => null,
  signOut: jest.fn(async () => undefined),
  statusOf: (t: { status: string }) => ({ status: t.status }),
  yearOf: () => ({ months: [{ month: "2026-12", income: 0, spent: 7000, saved: -7000, left: 100, empty: false, closed: false }], categories: [{ id: "food", name: "Food", color: null, amount: 7000 }], income: 0, spent: 7000, saved: -7000, under: 0, full: 0 }),
  pocketText: () => "left", signedAmount: (v: number, m: (n: number) => string) => (v < 0 ? `−${m(-v)}` : m(v)),
  billsOf: () => [{ key: "cost-0", name: "Rent", categoryId: null, amount: 2850000, due: "2027-01-01", note: "Due 1 Jan 2027", late: false }],
  kindOn: () => "pocket",
  toSpendEntry: (t: { type: string; amount: number; localDate: string }) => ({ amount: t.amount, localDate: t.localDate, countsAgainstPocket: t.type === "expense" }),
  pocketSpendByCategory: () => [{ id: "food", name: "Food", color: null, amount: 7000, limit: 8000 }],
}));

const settings: BudgetSettings = {
  monthlySalary: 8500000, fixed: [{ name: "Rent", amount: 2850000 }], variable: [{ name: "Power", amount: 320000 }],
  savings: { mode: "percent", value: 20 }, emergencyFund: 5000000,
};
const spends: SpendEntry[] = [
  { amount: 2710000, localDate: "2026-12-10", countsAgainstPocket: true },
  { amount: 42000, localDate: "2026-12-21", countsAgainstPocket: true },
];
const budget = (s = settings, sp = spends) => ({
  data: { ...computeBudget(s, sp, "2026-12-21"), currency: "INR", timezone: "Asia/Kolkata", today: "2026-12-21", timeline: monthTimeline(s, sp, "2026-12-21"), settings: s, plan: [{ startsOn: "2000-01-01", settings: s, alreadySpent: 0 }], spends: sp },
  error: null, refetch: jest.fn(),
});
const ok = (data: unknown) => ({ data, error: null, isError: false, refetch: jest.fn() });
const mutation = () => ({
  mutateAsync: jest.fn(async () => undefined), mutate: jest.fn((_: unknown, o?: { onSuccess?: () => void }) => o?.onSuccess?.()), reset: jest.fn(), isPending: false, isError: false, error: null,
});
const tx = { id: "t1", type: "expense", amount: 7000, title: "Chai", categoryId: "food", occurredAt: "2026-12-21T05:50:00Z", localDate: "2026-12-21", source: "manual", reviewStatus: "approved", paymentMethod: "cash", notes: null, receiptPath: null, recurringRuleId: null };

const bill = { id: "k", title: "Pay bill", description: null, status: "todo", priority: "high", dueAt: "2026-12-20T12:30:00Z", remindMinutesBefore: 10, repeat: "none", categoryId: null, tags: [], notDoneReason: null, completedAt: null };

beforeEach(() => {
  mockApi.useBudget = jest.fn(() => budget());
  mockApi.useProfile = jest.fn(() => ok({ fullName: "Aarav" }));
  mockApi.useTransactions = jest.fn(() => ok([tx]));
  mockApi.useCategories = jest.fn(() => ok([{ id: "food", name: "Food", kind: "pocket", color: "#F97316", icon: null, monthlyLimit: 8000 }]));
  mockApi.useOpenTasks = jest.fn(() => ok([{ id: "k", title: "Pay bill", status: "todo", priority: "high", dueAt: null }]));
  mockApi.useTasks = jest.fn(() => ok([bill, { ...bill, id: "d", title: "Old one", status: "done" }]));
  mockApi.useTasksDue = jest.fn(() => ok([bill]));
  mockApi.useYear = jest.fn(() => ok([tx]));
  mockApi.useFirstLogged = jest.fn(() => ok("2026-12-01"));
  mockApi.useCategoryCount = jest.fn(() => ok(4));
  mockApi.useSearchTransactions = jest.fn((q: unknown) => ok(q ? [{ ...tx, id: "far", title: "Chai in May", localDate: "2026-05-02" }] : undefined));
  mockShared.length = 0;
  mockApi.useRepeats = jest.fn(() => ok([]));
  mockApi.useAvatar = jest.fn(() => ok(undefined));
  mockApi.changePassword = jest.fn(async () => undefined);
  mockApi.deleteAccount = jest.fn(async () => true);
  mockApi.useWaiting = jest.fn(() => ok([]));
  mockApi.usePayees = jest.fn(() => ok([]));
  mockApi.useTwins = jest.fn(() => ok([]));
  mockApi.useNotes = jest.fn(() => ok([{ id: "n", title: "Trip", body: "Book the train", pinned: false, taskId: "k", updatedAt: "2026-12-20T05:00:00Z" }]));
  for (const h of ["useChangeRepeat", "useNotDone", "useDeleteCategory", "useSetRepeat", "useSaveAvatar", "useSetReceipt", "useCompleteTask", "useCreateTransaction", "useUpdateTransaction", "useDeleteTransaction", "useRestoreTransaction", "useUpdateTask", "useCreateTask", "useDeleteTask", "useSaveProfile", "useDecide", "useUndecide", "useSaveNote", "useDeleteNote", "useSaveBudget", "useSaveCategory"]) {
    const m = mutation();
    mockApi[h] = jest.fn(() => m);
  }
});

describe("Home", () => {
  it("shows what is left today and what stopping here does", async () => {
    await render(<MainScreen />);
    expect(screen.getByTestId("hero-remaining")).toHaveTextContent("₹416.36");
    expect(screen.getByText("Stop here and tomorrow rises to ₹878")).toBeTruthy();
    expect(screen.getByText(/87% of ₹80, near limit/)).toBeTruthy();
  });
  it("shows the month as a Milky Way: a planet opens its numbers and leads to its transactions", async () => {
    await render(<MainScreen />);
    expect(screen.queryByTestId("milky-way")).toBeNull();
    await fireEvent.press(screen.getByText("Milky Way"));
    expect(screen.getByTestId("milky-way")).toBeTruthy();
    await fireEvent(screen.getByLabelText("Food, ₹70, 87% of ₹80 · near limit, on 1 day"), "accessibilityAction", { nativeEvent: { actionName: "activate" } });
    expect(screen.getByText("87% of ₹80 · near limit")).toBeTruthy();
    await fireEvent.press(screen.getByText("See Food transactions"));
    expect(screen.queryByTestId("milky-way")).toBeNull();
    expect(screen.getByText("Chai")).toBeTruthy();
    await fireEvent.press(screen.getByText("Home"));
    expect(screen.getByTestId("milky-way")).toBeTruthy(); // the choice stays
    await fireEvent.press(screen.getByText("Orb"));
    expect(screen.queryByTestId("milky-way")).toBeNull();
  });
  it("has the Milky Way ready out of sight, where nobody can touch or hear it", async () => {
    jest.useFakeTimers();
    try {
      await render(<MainScreen />);
      const all = { includeHiddenElements: true };
      expect(screen.queryByTestId("milky-way", all)).toBeNull();
      await act(async () => { jest.advanceTimersByTime(1300); });
      expect(screen.getByTestId("milky-way", all)).toBeTruthy();
      expect(screen.queryByTestId("milky-way")).toBeNull();
      expect(screen.getByLabelText(/Allowance orb/)).toBeTruthy();
    } finally { jest.useRealTimers(); }
  });
  it("lists the bills coming up, and leads to everything that repeats", async () => {
    const gym = { id: "r", title: "Gym", type: "expense", amount: 150000, categoryId: null, frequency: "monthly", anchorDate: "2026-11-05", nextDate: "2027-01-05", active: true };
    mockApi.useRepeats = jest.fn(() => ok([gym]));
    await render(<MainScreen />);
    expect(screen.getByText("Due 1 Jan 2027")).toBeTruthy();
    await fireEvent.press(screen.getByText("Repeats"));
    expect(screen.getByText(/^Every month on the 5th · next /)).toBeTruthy();
    const change = mockApi.useChangeRepeat().mutateAsync;
    await fireEvent.press(screen.getByLabelText("Pause Gym"));
    expect(change).toHaveBeenLastCalledWith({ repeat: gym, change: { active: false }, today: "2026-12-21" });
    await fireEvent.press(await screen.findByText("Undo"));
    expect(change).toHaveBeenLastCalledWith({ repeat: gym, change: {}, today: "2026-12-21" });
    await fireEvent.press(screen.getByLabelText("Change Gym"));
    await fireEvent.changeText(screen.getByLabelText("Amount"), "1600");
    await fireEvent.press(screen.getByText("Save change"));
    expect(change).toHaveBeenLastCalledWith({ repeat: gym, change: { amount: 160000, frequency: "monthly", anchorDate: "2026-11-05", nextDate: "2027-01-05" }, today: "2026-12-21" });
    await fireEvent.press(await screen.findByLabelText("Stop Gym"));
    await fireEvent.press(screen.getByText("Stop repeating"));
    expect(change).toHaveBeenLastCalledWith({ repeat: gym, change: null, today: "2026-12-21" });
  });
  it("shows the overspend", async () => {
    mockApi.useBudget = jest.fn(() => budget(settings, [spends[0], { ...spends[1], amount: 95636 }]));
    await render(<MainScreen />);
    expect(screen.getByTestId("hero-remaining")).toHaveTextContent("−₹120.00");
  });
  it("leads an unconfigured user to the setup, with no fake amount", async () => {
    mockApi.useBudget = jest.fn(() => budget({ ...settings, monthlySalary: 0 }));
    await render(<MainScreen />);
    expect(screen.getByTestId("hero-remaining")).toHaveTextContent("₹—");
    expect(screen.getByText("Set up my budget")).toBeTruthy();
  });
  it("shows an error with a retry, never a number", async () => {
    mockApi.useBudget = jest.fn(() => ({ data: undefined, error: new Error("network down"), refetch: jest.fn() }));
    await render(<MainScreen />);
    expect(screen.getByRole("alert")).toHaveTextContent(/network down/);
    expect(screen.queryByTestId("hero-remaining")).toBeNull();
  });
  it("a screen reader can step the timeline back a day", async () => {
    await render(<MainScreen />);
    await fireEvent(screen.getByTestId("timeline"), "accessibilityAction", { nativeEvent: { actionName: "decrement" } });
    expect(screen.getByText("Spent on Sun 20 Dec")).toBeTruthy();
  });
});

describe("Money", () => {
  it("deletes from the sheet, and Undo restores the same row", async () => {
    await render(<MainScreen />);
    await fireEvent.press(screen.getByText("Money"));
    await fireEvent.press(screen.getByLabelText(/^Chai, −₹70.00/));
    await fireEvent.press(screen.getByText("Delete"));
    expect(mockApi.useDeleteTransaction().mutate).toHaveBeenCalledWith({ id: "t1", month: "2026-12" }, expect.anything());
    await fireEvent.press(await screen.findByText("Undo"));
    expect(mockApi.useRestoreTransaction().mutateAsync).toHaveBeenCalledWith("t1");
  });
  it("won't add without a valid amount, then saves paise", async () => {
    await render(<MainScreen />);
    await fireEvent(screen.getByLabelText("Add"), "longPress");
    await fireEvent.press(screen.getByText("Add expense"));
    expect(screen.getByText(/Enter an amount above 0/)).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText("Amount"), "1,250.50");
    await fireEvent.changeText(screen.getByLabelText("Title"), "Shoes");
    await fireEvent.press(screen.getByText("Add expense"));
    await waitFor(() => expect(mockApi.useCreateTransaction().mutateAsync).toHaveBeenCalledWith(expect.objectContaining({ amount: 125050, title: "Shoes", paymentMethod: "upi" })));
  });
});

describe("Money search", () => {
  it("narrows the month, and says when nothing matches", async () => {
    await render(<MainScreen />);
    await fireEvent.press(screen.getByText("Money"));
    expect(screen.queryByPlaceholderText("Title or note")).toBeNull();
    await fireEvent.press(screen.getByLabelText("Search this month"));
    await fireEvent.changeText(screen.getByPlaceholderText("Title or note"), "chai");
    expect(screen.getByLabelText(/^Chai/)).toBeTruthy();
    await fireEvent.press(screen.getByLabelText("Filters"));
    await fireEvent.press(screen.getByText("Income"));
    await fireEvent.press(screen.getByText("Show results"));
    expect(screen.getByText("Nothing in December 2026 matches.")).toBeTruthy();
    await fireEvent.press(screen.getByLabelText("Remove filter Income"));
    expect(screen.getByLabelText(/^Chai/)).toBeTruthy();
  });
});

describe("Tasks", () => {
  const open = async () => { await render(<MainScreen />); await fireEvent.press(screen.getByText("Tasks")); };
  it("groups open tasks, marks one done, and Undo puts it back", async () => {
    await open();
    expect(screen.getByText("Overdue · 1")).toBeTruthy();
    expect(screen.queryByText("Old one")).toBeNull();
    await fireEvent.press(screen.getByLabelText("Mark Pay bill done"));
    const save = mockApi.useUpdateTask().mutateAsync;
    expect(save).toHaveBeenLastCalledWith({ id: "k", patch: { status: "done" } });
    await fireEvent.press(await screen.findByText("Undo"));
    expect(save).toHaveBeenLastCalledWith({ id: "k", patch: { status: "todo" } });
  });
  it("needs a title before it adds, and saves the time chosen", async () => {
    await render(<MainScreen />);
    await fireEvent.press(screen.getByText("Tasks"));
    await fireEvent.press(screen.getByText("+ New task"));
    await fireEvent.press(screen.getByText("Today"));
    await fireEvent.press(screen.getByText("Add a time"));
    await fireEvent.press(screen.getByText("Add task"));
    expect(screen.getByText("Give it a title")).toBeTruthy();
    expect(mockApi.useCreateTask().mutateAsync).not.toHaveBeenCalled();
    await fireEvent.changeText(screen.getByLabelText("Title"), "Call");
    await fireEvent.press(screen.getByText("Add task"));
    await waitFor(() => expect(mockApi.useCreateTask().mutateAsync).toHaveBeenCalledWith(expect.objectContaining({ input: expect.objectContaining({ title: "Call", dueAt: "2026-12-21T15:12:00.000Z" }) })));
  });
  it("taking the date away also takes the reminder away", async () => {
    await open();
    await fireEvent.press(screen.getByLabelText("Edit Pay bill"));
    await fireEvent.press(screen.getByText("No date"));
    await fireEvent.press(screen.getByText("Save"));
    await waitFor(() => expect(mockApi.useUpdateTask().mutateAsync).toHaveBeenCalledWith({ id: "k", patch: expect.objectContaining({ dueAt: null, repeat: "none", remindMinutesBefore: null }) }));
  });
});

describe("Settings", () => {
  it("saves a new name", async () => {
    await render(<MainScreen />);
    await fireEvent.press(screen.getByText("Settings"));
    await fireEvent.press(screen.getByText("Edit name"));
    await fireEvent.changeText(screen.getByLabelText("Name"), "Asha");
    await fireEvent.press(screen.getByText("Save"));
    await waitFor(() => expect(mockApi.useSaveProfile().mutateAsync).toHaveBeenCalledWith({ fullName: "Asha" }));
  });
});

describe("Review", () => {
  const open = async () => { await render(<MainScreen />); await fireEvent.press(screen.getByText("Money")); await fireEvent.press(screen.getByText(/^Review/)); };
  it("approves what waits, and Undo puts it back", async () => {
    const w = { ...tx, id: "w", title: "Swiggy", reviewStatus: "pending", source: "shared_sms", rawText: "Rs 70 debited to SWIGGY" };
    mockApi.useWaiting = jest.fn(() => ok([w]));
    mockApi.useTwins = jest.fn(() => ok([tx]));
    await open();
    await fireEvent.press(screen.getByLabelText(/^Swiggy/));
    expect(screen.getByText(/You already have ₹70.00 · Chai/)).toBeTruthy();
    await fireEvent.press(screen.getByText("Approve"));
    await waitFor(() => expect(mockApi.useDecide().mutateAsync).toHaveBeenCalledWith(expect.objectContaining({ waiting: w, input: expect.objectContaining({ title: "Swiggy", amount: 7000 }) })));
    await fireEvent.press(await screen.findByText("Undo"));
    expect(mockApi.useUndecide().mutateAsync).toHaveBeenCalledWith(w);
  });
  it("reads a pasted SMS on the phone, and adds only what is approved", async () => {
    await open();
    await fireEvent.changeText(screen.getByLabelText("Paste a bank SMS"), "HDFC Bank: Rs 450.00 debited from a/c **1234 to SWIGGY on 03-Dec-26");
    await fireEvent.press(screen.getByText("Read it"));
    expect(screen.getByLabelText("Amount").props.value).toBe("450");
    await fireEvent.press(screen.getByText("Approve"));
    const save = mockApi.useDecide().mutateAsync;
    await waitFor(() => expect(save).toHaveBeenCalledWith(expect.objectContaining({ waiting: null, input: expect.objectContaining({ amount: 45000, id: expect.any(String) }) })));
    expect(JSON.stringify(save.mock.calls[0])).not.toContain("1234");
  });
});

describe("Notes", () => {
  const open = async () => { await render(<MainScreen />); await fireEvent.press(screen.getByText("Tasks")); await fireEvent.press(screen.getByText("Notes")); await fireEvent.press(screen.getByLabelText("Open Trip")); };
  it("saves on closing and keeps the linked task", async () => {
    await open();
    await fireEvent.changeText(screen.getByLabelText("Text"), "Book the bus");
    await fireEvent.press(screen.getByLabelText("Close"));
    await waitFor(() => expect(mockApi.useSaveNote().mutateAsync).toHaveBeenCalledWith({ id: "n", title: "Trip", body: "Book the bus", pinned: false, taskId: "k" }));
  });
  it("keeps the text on screen when saving fails", async () => {
    mockApi.useSaveNote().mutateAsync.mockRejectedValue(new Error("network down"));
    await open();
    await fireEvent.changeText(screen.getByLabelText("Text"), "Book the bus");
    await fireEvent.press(screen.getByText("Save"));
    expect(await screen.findByText(/Your text is still here/)).toBeTruthy();
    expect(screen.getByLabelText("Text").props.value).toBe("Book the bus");
  });
});

describe("First budget", () => {
  it("shows today's amount while typing, refuses two costs with one name, then saves", async () => {
    mockApi.useBudget = jest.fn(() => { const none = { ...settings, monthlySalary: 0, fixed: [], variable: [], emergencyFund: 0 }, d = budget(none, []); return { ...d, data: { ...d.data, plan: [] } }; });
    await render(<MainScreen />);
    await fireEvent.press(screen.getByText("Set up my budget"));
    await fireEvent.press(screen.getByText("Finish · see today"));
    expect(screen.getByText("Salary: enter an amount above 0.")).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText("Salary each month, after tax"), "85000");
    await fireEvent.changeText(screen.getByLabelText("Rent, a month"), "28500");
    await fireEvent.changeText(screen.getByLabelText("Maid, a month"), "500");
    await fireEvent.changeText(screen.getAllByLabelText("Cost 2")[0], "rent");
    await fireEvent.press(screen.getByText("Finish · see today"));
    expect(screen.getByText(/two costs called “rent”/)).toBeTruthy();
    await fireEvent.press(screen.getByLabelText("Remove rent"));
    await fireEvent.changeText(screen.getByLabelText("Electricity, a month"), "3200");
    await fireEvent.changeText(screen.getByLabelText("Pocket money already spent in December"), "27520");
    // 85,000 − 28,500 − 3,200 − 17,000 = 36,300, less 27,520, over 11 days
    expect(screen.getByText("That is ₹798.18 for today.")).toBeTruthy();
    await fireEvent.press(screen.getByText("Finish later"));
    await fireEvent.press(screen.getByText("Set up my budget"));
    expect(screen.getByLabelText("Rent, a month").props.value).toBe("28500");
    await fireEvent.press(screen.getByText("Finish · see today"));
    await waitFor(() => expect(mockApi.useSaveBudget().mutateAsync).toHaveBeenCalledWith(expect.objectContaining({ monthlySalary: 8500000, fixed: [{ name: "Rent", amount: 2850000 }], variable: [{ name: "Electricity", amount: 320000 }], alreadySpent: 2752000 })));
  });
});

describe("Categories", () => {
  it("changes a limit and keeps the group and icon", async () => {
    await render(<MainScreen />);
    await fireEvent.press(screen.getByText("Money"));
    await fireEvent.press(screen.getByText("Categories"));
    await fireEvent.press(screen.getByLabelText("Food, ₹70 of ₹80. Edit"));
    await fireEvent.changeText(screen.getByLabelText("Monthly limit"), "6000");
    await fireEvent.press(screen.getByText("Save"));
    await waitFor(() => expect(mockApi.useSaveCategory().mutateAsync).toHaveBeenCalledWith({ id: "food", input: { name: "Food", kind: "pocket", color: "#F97316", icon: "bowl", monthlyLimit: 600000 } }));
  });
});

describe("Signing in", () => {
  it("creates an account, and says where the link went", async () => {
    mockApi.signUp = jest.fn(async () => false);
    await render(<LoginScreen demo={{}} site="https://x.test" />);
    await fireEvent.press(screen.getByText("Create account"));
    await fireEvent.changeText(screen.getByLabelText("Email"), " a@x.co ");
    await fireEvent.changeText(screen.getByLabelText("Password"), "short");
    await fireEvent.press(screen.getByText("Create my account"));
    expect(screen.getByRole("alert")).toHaveTextContent(/at least 10 characters/);
    expect(mockApi.signUp).not.toHaveBeenCalled();
    await fireEvent.changeText(screen.getByLabelText("Password"), "a long phrase 1");
    await fireEvent.press(screen.getByText("Create my account"));
    expect(await screen.findByText(/We sent a link to a@x.co/)).toBeTruthy();
    expect(mockApi.signUp).toHaveBeenCalledWith({}, "a@x.co", "a long phrase 1", "https://x.test");
  });
  it("offers a password reset only when there is a website to open the link", async () => {
    mockApi.requestPasswordReset = jest.fn(async () => undefined);
    const { unmount } = await render(<LoginScreen demo={{}} />);
    expect(screen.queryByText("Forgot password?")).toBeNull();
    await unmount();
    await render(<LoginScreen demo={{}} site="https://x.test" />);
    await fireEvent.press(screen.getByText("Forgot password?"));
    await fireEvent.changeText(screen.getByLabelText("Email"), "a@x.co");
    await fireEvent.press(screen.getByText("Send reset link"));
    expect(await screen.findByText(/If a@x.co has an account/)).toBeTruthy();
    expect(mockApi.requestPasswordReset).toHaveBeenCalledWith({}, "a@x.co", "https://x.test/reset-password");
  });
});

describe("Analytics", () => {
  it("shows the month's totals and the plan next to what was logged", async () => {
    await render(<MainScreen />);
    await fireEvent.press(screen.getByText("Money"));
    await fireEvent.press(screen.getByText("Analytics"));
    expect(screen.getByText("₹27,520")).toBeTruthy(); // 27,100 + 420
    expect(screen.getByText("₹1,310.48")).toBeTruthy(); // over 21 days
    expect(screen.getByText("December report")).toBeTruthy();
    expect(screen.getByText("Planned ₹28,500")).toBeTruthy();
  });
});

describe("App lock", () => {
  it("is refused without a screen lock, then hides everything until the phone says yes", async () => {
    mockLock.level = 0;
    const { unmount } = await render(<MainScreen />);
    await fireEvent.press(screen.getByText("Settings"));
    await fireEvent.press(await screen.findByText("Turn on the lock"));
    expect(await screen.findByText(/Set up a screen lock/)).toBeTruthy();
    mockLock.level = 3;
    await fireEvent.press(screen.getByText("Turn on the lock"));
    expect(await screen.findByText("Turn off the lock")).toBeTruthy();
    await unmount();
    mockLock.success = false;
    await render(<LockGate><Text>Secret</Text></LockGate>);
    expect(await screen.findByText("Not unlocked. Try again.")).toBeTruthy();
    expect(screen.queryByText("Secret")).toBeNull();
    mockLock.success = true;
    await fireEvent.press(screen.getByText("Unlock"));
    expect(await screen.findByText("Secret")).toBeTruthy();
  });
  it("opens nothing on top of the lock from a widget, only after it", async () => {
    const heard: ((s: string) => void)[] = [];
    const spy = jest.spyOn(AppState, "addEventListener").mockImplementation(((_e: string, f: (s: string) => void) => { heard.push(f); return { remove: () => undefined }; }) as never);
    const clock = jest.spyOn(Date, "now");
    mockStore["financetask.lock"] = "1"; mockLock.success = true;
    await render(<LockGate><MainScreen /></LockGate>);
    await screen.findByText("Settings");
    const t = 1_800_000_000_000;
    mockLock.success = false;
    clock.mockReturnValue(t); await act(async () => heard.forEach((f) => f("background")));
    clock.mockReturnValue(t + 61_000); await act(async () => heard.forEach((f) => f("active")));
    clock.mockRestore();
    expect(await screen.findByText("Not unlocked. Try again.")).toBeTruthy();
    await act(async () => mockEntry.run!({ open: "add/expense" }));
    expect(screen.queryByLabelText("Amount")).toBeNull();
    mockLock.success = true;
    await fireEvent.press(screen.getByText("Unlock"));
    expect(await screen.findByLabelText("Amount")).toBeTruthy();
    spy.mockRestore(); delete mockStore["financetask.lock"];
  });
});

describe("Settings pages", () => {
  const go = async (label: string) => {
    await render(<MainScreen />);
    await fireEvent.press(screen.getByText("Settings"));
    await fireEvent.press(screen.getByText(label));
  };
  it("changes the budget: shows tomorrow's amount, keeps the draft across tabs, then saves", async () => {
    await go("Change budget");
    expect(screen.getByText("Nothing to save")).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText("Salary each month, after tax"), "90000");
    expect(screen.getByText(/^Your daily amount from tomorrow: .* → /)).toBeTruthy();
    await fireEvent.press(screen.getByText("Home"));
    await fireEvent.press(screen.getByText("Settings"));
    expect(screen.getByText("You have edits that aren't saved yet.")).toBeTruthy();
    await fireEvent.press(screen.getByText("Change budget"));
    await fireEvent.press(screen.getByLabelText("Edit Rent"));
    await fireEvent.changeText(screen.getByLabelText("Name"), "power");
    await fireEvent.press(screen.getByText("Update"));
    expect(screen.getByText("You already have a cost with this name.")).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText("Name"), "Rent");
    await fireEvent.press(screen.getByText("Once a year"));
    await fireEvent.changeText(screen.getByLabelText("Amount a year"), "120000");
    expect(screen.getByText("₹10,000.00 is held back each month.")).toBeTruthy();
    await fireEvent.press(screen.getByText("Update"));
    await fireEvent.press(screen.getByText("Save 2 changes"));
    const sent = mockApi.useSaveBudget().mutateAsync.mock.calls[0][0];
    expect(sent).toMatchObject({ monthlySalary: 9000000, fixed: [{ name: "Rent", amount: 1000000, yearly: 12000000, dueMonth: 12, dueDay: 21 }], variable: [{ name: "Power", amount: 320000 }] });
    expect(screen.getByText("Budget saved.")).toBeTruthy();
  });
  it("won't wipe the budget with an empty salary, and keeps the edits when saving fails", async () => {
    await go("Change budget");
    await fireEvent.changeText(screen.getByLabelText("Salary each month, after tax"), "");
    await fireEvent.press(screen.getByText("Save 1 change"));
    expect(screen.getByText("Salary: enter an amount above 0.")).toBeTruthy();
    mockApi.useSaveBudget().mutateAsync.mockRejectedValueOnce(new Error("Network request failed"));
    await fireEvent.changeText(screen.getByLabelText("Salary each month, after tax"), "90000");
    await fireEvent.press(screen.getByText("Save 1 change"));
    expect(screen.getByText(/^Couldn't save\. .*Your edits are still here\.$/)).toBeTruthy();
    expect(screen.getByLabelText("Salary each month, after tax").props.value).toBe("90000");
  });
  it("refuses a short password before asking the server", async () => {
    await go("Change password");
    await fireEvent.changeText(screen.getByLabelText("Current password"), "old");
    await fireEvent.changeText(screen.getByLabelText("New password"), "short");
    const button = screen.getAllByText("Change password").at(-1)!;
    await fireEvent.press(button);
    expect(mockApi.changePassword).not.toHaveBeenCalled();
    await fireEvent.changeText(screen.getByLabelText("New password"), "long enough one");
    await fireEvent.press(button);
    expect(screen.getByText("Password changed.")).toBeTruthy();
  });
  it("deletes only after the typed word and the last question", async () => {
    await go("Delete account");
    await fireEvent.press(screen.getByText("Continue"));
    expect(screen.queryByText("Delete my account")).toBeNull();
    await fireEvent.changeText(screen.getByLabelText("Type DELETE to confirm"), "DELETE");
    await fireEvent.press(screen.getByText("Continue"));
    expect(mockApi.deleteAccount).not.toHaveBeenCalled();
    mockApi.deleteAccount.mockRejectedValueOnce(Object.assign(new Error("no"), { status: 500 }));
    await fireEvent.changeText(screen.getByLabelText("Your password"), "pw");
    await fireEvent.press(screen.getByText("Delete my account"));
    expect(screen.getByText(/^Nothing was removed and you're still signed in/)).toBeTruthy();
    await fireEvent.press(screen.getByText("Delete my account"));
    expect(mockApi.deleteAccount).toHaveBeenCalledTimes(2);
  });
  it("the shared demo can change neither", async () => {
    mockApi.useProfile = jest.fn(() => ok({ fullName: "Demo", isDemo: true }));
    await go("Delete account");
    expect(screen.queryByLabelText("Type DELETE to confirm")).toBeNull();
  });
});

describe("Receipts", () => {
  it("a picture chosen for a new expense goes to that same expense", async () => {
    await render(<MainScreen />);
    await fireEvent(screen.getByLabelText("Add"), "longPress");
    await fireEvent.changeText(screen.getByLabelText(/^Amount/), "50");
    await fireEvent.changeText(screen.getByLabelText(/^(Title|What|Name)/), "Tea");
    await fireEvent.press(screen.getByText("Take a photo"));
    expect(screen.getByText("A picture is ready. It is sent when you save.")).toBeTruthy();
    await fireEvent.press(screen.getByText("Add expense"));
    const made = mockApi.useCreateTransaction().mutateAsync.mock.calls[0][0];
    expect(mockApi.useSetReceipt().mutateAsync.mock.calls[0][0]).toMatchObject({ tx: { id: made.id, receiptPath: null }, file: { size: 3 } });
  });
});

describe("Home, closer to the design", () => {
  it("a past day has its own numbers and what they went on", async () => {
    mockApi.useTransactions = jest.fn(() => ok([tx, { ...tx, id: "x", title: "Train", localDate: "2026-12-20" }]));
    await render(<MainScreen />);
    await fireEvent(screen.getByTestId("timeline"), "accessibilityAction", { nativeEvent: { actionName: "decrement" } });
    expect(screen.getByTestId("hero-past")).toHaveTextContent("₹0.00");
    expect(screen.getByText("That day's spending")).toBeTruthy();
    expect(screen.getByText("Train")).toBeTruthy();
    expect(screen.queryByText("Chai")).toBeNull();
    await fireEvent.press(screen.getAllByText("Back to today")[0]);
    expect(screen.getByTestId("hero-remaining")).toHaveTextContent("₹416.36");
  });
  it("the eye covers every amount, also for a screen reader", async () => {
    await render(<MainScreen />);
    await fireEvent.press(screen.getByLabelText("Hide amounts"));
    expect(screen.getByTestId("hero-remaining")).toHaveTextContent("₹••••");
    expect(screen.queryByText(/₹\s?\d/)).toBeNull();
    expect(screen.queryByLabelText(/₹\s?\d/)).toBeNull();
    await fireEvent.press(screen.getByLabelText("Show amounts"));
    expect(screen.getByTestId("hero-remaining")).toHaveTextContent("₹416.36");
  });
});

describe("The add sheet", () => {
  const open = async () => {
    await render(<MainScreen />);
    await fireEvent(screen.getByLabelText("Add"), "longPress");
    await fireEvent.changeText(screen.getByLabelText("Amount"), "299");
    await fireEvent.changeText(screen.getByLabelText("Title"), "Airtel");
  };
  it("saves the date and time chosen, and starts the repeat with it", async () => {
    await open();
    await fireEvent.press(screen.getByLabelText(/^Date, /));
    await fireEvent.press(screen.getByLabelText(/^Time, /));
    await fireEvent.press(screen.getByText("Every month on the 20th"));
    await fireEvent.press(screen.getByText("Add expense"));
    const made = mockApi.useCreateTransaction().mutateAsync.mock.calls[0][0];
    expect(made.occurredAt).toBe("2026-12-20T15:12:00.000Z");
    expect(mockApi.useSetRepeat().mutateAsync.mock.calls[0][0]).toMatchObject({ tx: { id: made.id }, date: "2026-12-20", every: "monthly" });
  });
  it("narrows by category and source, and says so", async () => {
    await render(<MainScreen />);
    await fireEvent.press(screen.getByText("Money"));
    await fireEvent.press(screen.getByLabelText("Filters"));
    await fireEvent.press(screen.getByText("Shared SMS"));
    expect(screen.queryByLabelText(/^Chai/)).toBeNull();
    expect(screen.getByText(/Nothing in .* matches/)).toBeTruthy();
    await fireEvent.press(screen.getByText("Any source"));
    await fireEvent.press(screen.getByText("Food"));
    expect(screen.getByLabelText(/^Chai/)).toBeTruthy();
  });
});

describe("The + button and search", () => {
  it("fans out, and each action opens its own form", async () => {
    await render(<MainScreen />);
    await fireEvent.press(screen.getByLabelText("Add"));
    await fireEvent.press(screen.getByLabelText("Add: Income"));
    expect(screen.getByText("Add income")).toBeTruthy();
    await fireEvent.press(screen.getByLabelText("Close"));
    await fireEvent.press(screen.getByLabelText("Add"));
    await fireEvent.press(screen.getByLabelText("Add: Note"));
    expect(screen.getByText("New note")).toBeTruthy();
  });
  it("turns words into a draft, and finds an entry from any month", async () => {
    await render(<MainScreen />);
    await fireEvent.press(screen.getByLabelText("Search or add"));
    await fireEvent.changeText(screen.getByLabelText("What are you looking for?"), "spent 250 on tea");
    await fireEvent.press(screen.getByText("Add ₹250.00 · Tea"));
    expect(screen.getByLabelText("Amount").props.value).toBe("250");
    expect(mockApi.useCreateTransaction().mutateAsync).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByLabelText("Close"));
    await fireEvent.press(screen.getByLabelText("Search or add"));
    await fireEvent.changeText(screen.getByLabelText("What are you looking for?"), "chai");
    await fireEvent.press(await screen.findByLabelText(/^Chai in May/));
    expect(screen.getByLabelText("Title").props.value).toBe("Chai in May");
  });
});

describe("Tasks, board and calendar", () => {
  const go = async (part: string) => { await render(<MainScreen />); await fireEvent.press(screen.getByText("Tasks")); await fireEvent.press(screen.getByText(part)); };
  it("asks why it wasn't done, and offers another day", async () => {
    await go("List");
    await fireEvent.press(screen.getByLabelText("Edit Pay bill"));
    await fireEvent.press(screen.getByText("Not done…"));
    await fireEvent.press(screen.getByText("Save & reschedule"));
    expect(screen.getByText("Pick a reason.")).toBeTruthy();
    await fireEvent.press(screen.getByText("No time"));
    await fireEvent.press(screen.getByText("Save & reschedule"));
    expect(mockApi.useNotDone().mutateAsync.mock.calls[0][0]).toMatchObject({ reason: "No time", newDue: "2026-12-22T12:30:00.000Z" });
  });
  it("shows finished tasks on the board and opens one again", async () => {
    await go("Board");
    await fireEvent.press(screen.getByText("Done · 1"));
    await fireEvent.press(screen.getByLabelText("Open Old one again"));
    expect(mockApi.useUpdateTask().mutateAsync).toHaveBeenCalledWith({ id: "d", patch: { status: "todo" } });
  });
  it("lists a day of the calendar", async () => {
    await go("Calendar");
    expect(screen.getByText("Nothing due.")).toBeTruthy();
    await fireEvent.press(screen.getByLabelText(/20 December 2026, 1 to do/));
    expect(screen.getByText("Pay bill")).toBeTruthy();
  });
  it("saves a reminder, a category and tags", async () => {
    await go("List");
    await fireEvent.press(screen.getByLabelText("Edit Pay bill"));
    await fireEvent.press(screen.getByText("1 hour before"));
    await fireEvent.press(screen.getByText("Food"));
    await fireEvent.changeText(screen.getByLabelText("Tags"), "#Bike bike, home");
    await fireEvent.press(screen.getByText("Save"));
    expect(mockApi.useUpdateTask().mutateAsync.mock.calls[0][0].patch).toMatchObject({ remindMinutesBefore: 60, categoryId: "food", tags: ["bike", "home"], dueAt: bill.dueAt });
  });
});

describe("Categories and reports", () => {
  it("says what a new group does, and won't turn spending into income", async () => {
    await render(<MainScreen />);
    await fireEvent.press(screen.getByText("Money"));
    await fireEvent.press(screen.getByText("Categories"));
    await fireEvent.press(screen.getByLabelText(/^Food, .* Edit$/));
    await fireEvent.press(screen.getAllByText("Fixed").at(-1)!);
    expect(screen.getByText(/^Counts from tomorrow\./)).toBeTruthy();
    await fireEvent.press(screen.getAllByText("Income").at(-1)!);
    expect(screen.getByText(/can't change between spending and income/)).toBeTruthy();
    await fireEvent.press(screen.getByText("Save"));
    expect(mockApi.useSaveCategory().mutateAsync).not.toHaveBeenCalled();
  });
  it("asks where the transactions of a deleted category go", async () => {
    mockApi.useCategories = jest.fn(() => ok([{ id: "food", name: "Food", kind: "pocket", color: "#F97316", icon: null, monthlyLimit: 8000 }, { id: "o", name: "Other", kind: "pocket", color: "#F97316", icon: null, monthlyLimit: null }]));
    await render(<MainScreen />);
    await fireEvent.press(screen.getByText("Money"));
    await fireEvent.press(screen.getByText("Categories"));
    await fireEvent.press(screen.getByLabelText(/^Food, .* Edit$/));
    await fireEvent.press(screen.getByText("Delete…"));
    expect(screen.getByText("It has 4 transactions. Where should they go?")).toBeTruthy();
    await fireEvent.press(screen.getByText("Move & delete"));
    expect(mockApi.useDeleteCategory().mutateAsync).toHaveBeenCalledWith({ id: "food", then: { moveTo: "o" } });
  });
  it("shares the year as PDF and CSV", async () => {
    await render(<MainScreen />);
    await fireEvent.press(screen.getByText("Money"));
    await fireEvent.press(screen.getByText("Analytics"));
    await fireEvent.press(screen.getByText("Year"));
    await fireEvent.press(screen.getByText("Share PDF"));
    await fireEvent.press(screen.getByText("Share CSV"));
    expect(mockShared.map(([n]) => n)).toEqual(["financetask-2026", "financetask-2026"]);
    expect(mockShared[1][1]).toContain('"2026-12","INR","0","70","-70","1"');
  });
});

describe("Opened from outside", () => {
  it("a shared message waits in Review, and a widget opens the form", async () => {
    await render(<MainScreen />);
    await act(async () => mockEntry.run!({ shared: "Rs.250.00 debited from a/c XX12 to VPA tea@upi" }));
    expect(screen.getByDisplayValue(/Rs\.250\.00 debited/)).toBeTruthy();
    expect(mockApi.useDecide().mutateAsync).not.toHaveBeenCalled();
    await act(async () => mockEntry.run!({ open: "add/income" }));
    expect(screen.getByText("Add income")).toBeTruthy();
    await act(async () => mockEntry.run!({ open: "delete/everything" }));
    expect(screen.getByTestId("hero-remaining")).toBeTruthy();
  });
});

describe("The assistant", () => {
  afterEach(() => { mockAi = false; });
  it("has Scan receipt and Ask AI in the + menu while the AI is on, and the scan opens the camera at once", async () => {
    const scan = jest.fn(async () => undefined);
    mockApi.useAssistant = jest.fn(() => ({ messages: [], pending: false, problem: null, usage: { used: 0, allowed: 30 }, known: true, limit: false, failed: null, send: jest.fn(), scan, clear: jest.fn(), change: jest.fn() }));
    mockAi = true;
    await render(<MainScreen />);
    await fireEvent.press(screen.getByLabelText("Add"));
    await fireEvent.press(screen.getByLabelText("Add: Ask AI"));
    expect(screen.getByText(/Ask about your money/)).toBeTruthy();
    expect(scan).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByLabelText("Close"));
    await fireEvent.press(screen.getByLabelText("Add"));
    await fireEvent.press(screen.getByLabelText("Add: Scan receipt"));
    await waitFor(() => expect(scan).toHaveBeenCalledTimes(1));
  });
  const card = { id: "c", at: "open", proposal: {}, ready: { kind: "money", date: "2026-12-21", category: null, input: { type: "expense", amount: 25000, title: "Lunch", categoryId: null, occurredAt: "2026-12-21T07:45:00Z" } } };
  const assistant = (over: object) => ({ messages: [], pending: false, problem: null, usage: { used: 1, allowed: 30 }, known: true, limit: false, failed: null, send: jest.fn(), scan: jest.fn(), confirm: jest.fn(), undo: jest.fn(), change: jest.fn(), clear: jest.fn(), ...over });
  it("isn't there while the AI is off", async () => {
    await render(<MainScreen />);
    expect(screen.queryByLabelText("Assistant")).toBeNull();
  });
  it("asks only when told to, and a card opens in the form or is confirmed", async () => {
    mockAi = true;
    const a = assistant({ messages: [{ id: "m", role: "assistant", text: "Here it is.", cards: [card] }] });
    mockApi.useAssistant = jest.fn(() => a);
    await render(<MainScreen />);
    await fireEvent.press(screen.getByLabelText("Search or add"));
    await fireEvent.changeText(screen.getByLabelText("What are you looking for?"), "can I buy shoes");
    await fireEvent.press(screen.getByText("Ask the assistant “can I buy shoes”"));
    expect(a.send).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByText("Send"));
    expect(a.send).toHaveBeenCalledWith("can I buy shoes");
    await fireEvent.press(screen.getByText("Confirm"));
    expect(a.confirm).toHaveBeenCalledWith(card);
    await fireEvent.press(screen.getByText("Edit"));
    expect(screen.getByLabelText("Amount").props.value).toBe("250");
    expect(screen.getByLabelText("Title").props.value).toBe("Lunch");
  });
  it("says when today's requests are used up", async () => {
    mockAi = true;
    mockApi.useAssistant = jest.fn(() => assistant({ limit: true, usage: { used: 30, allowed: 30 } }));
    await render(<MainScreen />);
    await fireEvent.press(screen.getByLabelText("Assistant"));
    expect(screen.getByText("30 of 30 requests used today")).toBeTruthy();
  });
});

it("changes the theme and the accent on this phone", async () => {
  const set = jest.spyOn(Appearance, "setColorScheme").mockImplementation(() => undefined);
  mockApi.useProfile = jest.fn(() => ok({ fullName: "Aarav", timezone: "Asia/Kolkata", currency: "INR", weekStart: 1 }));
  await render(<MainScreen />);
  await fireEvent.press(screen.getByText("Settings"));
  await fireEvent.press(screen.getByText("Preferences"));
  await fireEvent.press(screen.getByRole("radio", { name: "Money" }));
  expect(set).toHaveBeenLastCalledWith("dark");
  await fireEvent.press(screen.getByText("Like the phone"));
  expect(set).toHaveBeenLastCalledWith(null);
  await fireEvent.press(screen.getByText("Matcha"));
  expect(screen.getByRole("radio", { name: "Matcha" })).toBeChecked();
  await act(async () => { setAccent("ai"); setTheme("system"); });
  set.mockRestore();
});
