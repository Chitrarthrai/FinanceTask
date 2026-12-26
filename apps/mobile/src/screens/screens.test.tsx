import { computeBudget, monthTimeline, type BudgetSettings, type SpendEntry } from "@financetask/core";
import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { MainScreen } from "./MainScreen";

const mockApi: Record<string, jest.Mock> = {};
jest.mock("@financetask/api", () => ({
  ...["useBudget", "useProfile", "useTransactions", "useCategories", "useOpenTasks", "useCompleteTask", "useCreateTransaction", "useUpdateTransaction", "useDeleteTransaction", "useRestoreTransaction", "useTasks", "useUpdateTask", "useCreateTask", "useDeleteTask", "useSaveProfile", "useWaiting", "usePayees", "useTwins", "useDecide", "useUndecide", "useNotes", "useSaveNote", "useDeleteNote"].reduce(
    (all, name) => ({ ...all, [name]: (...args: unknown[]) => mockApi[name](...args) }), {}),
  useApiClient: () => ({}),
  signOut: jest.fn(),
  statusOf: (t: { status: string }) => ({ status: t.status }),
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
  mockApi.useWaiting = jest.fn(() => ok([]));
  mockApi.usePayees = jest.fn(() => ok([]));
  mockApi.useTwins = jest.fn(() => ok([]));
  mockApi.useNotes = jest.fn(() => ok([{ id: "n", title: "Trip", body: "Book the train", pinned: false, taskId: "k", updatedAt: "2026-12-20T05:00:00Z" }]));
  for (const h of ["useCompleteTask", "useCreateTransaction", "useUpdateTransaction", "useDeleteTransaction", "useRestoreTransaction", "useUpdateTask", "useCreateTask", "useDeleteTask", "useSaveProfile", "useDecide", "useUndecide", "useSaveNote", "useDeleteNote"]) {
    const m = mutation();
    mockApi[h] = jest.fn(() => m);
  }
});

describe("Home", () => {
  it("shows what is left today and what stopping here does", async () => {
    await render(<MainScreen />);
    expect(screen.getByTestId("hero-remaining")).toHaveTextContent("₹416.36");
    expect(screen.getByText("Stop here and tomorrow rises to ₹878")).toBeTruthy();
    expect(screen.getByText(/88% of ₹80, near limit/)).toBeTruthy();
  });
  it("shows the overspend", async () => {
    mockApi.useBudget = jest.fn(() => budget(settings, [spends[0], { ...spends[1], amount: 95636 }]));
    await render(<MainScreen />);
    expect(screen.getByTestId("hero-remaining")).toHaveTextContent("−₹120.00");
  });
  it("tells an unconfigured user where to set up, with no fake amount", async () => {
    mockApi.useBudget = jest.fn(() => budget({ ...settings, monthlySalary: 0 }));
    await render(<MainScreen />);
    expect(screen.getByTestId("hero-remaining")).toHaveTextContent("₹—");
    expect(screen.getByText(/on the website, under Settings/)).toBeTruthy();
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
    expect(screen.getByText(/that day · 20 Dec/)).toBeTruthy();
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
    await fireEvent.press(screen.getByLabelText("Add transaction"));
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
    await fireEvent.changeText(screen.getByLabelText("Search this month"), "chai");
    expect(screen.getByLabelText(/^Chai/)).toBeTruthy();
    await fireEvent.press(screen.getByText("Income"));
    expect(screen.getByText("Nothing in December 2026 matches.")).toBeTruthy();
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
  it("needs a title and a readable time before it adds", async () => {
    await open();
    await fireEvent.press(screen.getByText("+ New task"));
    await fireEvent.press(screen.getByText("Tomorrow"));
    await fireEvent.changeText(screen.getByLabelText("Time, if any"), "25:00");
    await fireEvent.press(screen.getByText("Add task"));
    expect(screen.getByText("Give it a title")).toBeTruthy();
    expect(screen.getByText(/Write it like 18:30/)).toBeTruthy();
    const add = mockApi.useCreateTask().mutateAsync;
    expect(add).not.toHaveBeenCalled();
    await fireEvent.changeText(screen.getByLabelText("Title"), "Call bank");
    await fireEvent.changeText(screen.getByLabelText("Time, if any"), "9:05");
    await fireEvent.press(screen.getByText("Add task"));
    await waitFor(() => expect(add).toHaveBeenCalledWith({ id: expect.any(String), input: expect.objectContaining({ title: "Call bank", dueAt: "2026-12-22T03:35:00.000Z" }) }));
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
