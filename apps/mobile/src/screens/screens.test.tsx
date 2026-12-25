import { computeBudget, monthTimeline, type BudgetSettings, type SpendEntry } from "@financetask/core";
import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { MainScreen } from "./MainScreen";

const mockApi: Record<string, jest.Mock> = {};
jest.mock("@financetask/api", () => ({
  ...["useBudget", "useProfile", "useTransactions", "useCategories", "useOpenTasks", "useCompleteTask", "useCreateTransaction", "useUpdateTransaction", "useDeleteTransaction", "useRestoreTransaction"].reduce(
    (all, name) => ({ ...all, [name]: (...args: unknown[]) => mockApi[name](...args) }), {}),
  useApiClient: () => ({}),
  signOut: jest.fn(),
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

beforeEach(() => {
  mockApi.useBudget = jest.fn(() => budget());
  mockApi.useProfile = jest.fn(() => ok({ fullName: "Aarav" }));
  mockApi.useTransactions = jest.fn(() => ok([tx]));
  mockApi.useCategories = jest.fn(() => ok([{ id: "food", name: "Food", kind: "pocket", color: "#F97316", icon: null, monthlyLimit: 8000 }]));
  mockApi.useOpenTasks = jest.fn(() => ok([{ id: "k", title: "Pay bill", status: "todo", priority: "high", dueAt: null }]));
  for (const h of ["useCompleteTask", "useCreateTransaction", "useUpdateTransaction", "useDeleteTransaction", "useRestoreTransaction"]) {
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
    expect(mockApi.useRestoreTransaction().mutate).toHaveBeenCalledWith("t1", expect.anything());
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
