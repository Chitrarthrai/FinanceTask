import type { BudgetData, Task, Transaction } from "@financetask/api";
import { budgetOn, planTimeline, type BudgetVersion } from "@financetask/core";
import { onReminderTap, plan, planReminders } from "./reminders";
import { widgetData } from "./widgets";

jest.mock("expo-file-system", () => jest.requireActual("./files.mock"));
const mockPlanned: string[] = [];
let mockLast: unknown = null;
jest.mock("expo-notifications", () => ({
  getLastNotificationResponse: () => mockLast,
  clearLastNotificationResponse: () => { mockLast = null; },
  addNotificationResponseReceivedListener: () => ({ remove: () => undefined }),
  SchedulableTriggerInputTypes: { DATE: "date" },
  cancelAllScheduledNotificationsAsync: async () => { await Promise.resolve(); mockPlanned.length = 0; },
  scheduleNotificationAsync: async (n: { identifier: string }) => { await Promise.resolve(); mockPlanned.push(n.identifier); },
}));

const zone = "Asia/Kolkata";
const task = (id: string, over: Partial<Task>) => ({ id, title: id, status: "todo", priority: "medium", dueAt: "2026-12-21T12:30:00Z", remindMinutesBefore: 60, ...over }) as Task;
const quiet = { from: "22:30", until: "07:00", urgent: true };
const at = (list: ReturnType<typeof plan>) => list.map((p) => `${p.id} ${p.at.toISOString()}`);

describe("planning reminders", () => {
  const now = new Date("2026-12-21T06:00:00Z");
  it("plans open tasks still to come, soonest first", () => {
    expect(at(plan([task("late", { dueAt: "2026-12-25T12:30:00Z" }), task("a", {}), task("done", { status: "done" }), task("none", { remindMinutesBefore: null }), task("over", { dueAt: "2026-12-20T12:30:00Z" })], zone, null, now)))
      .toEqual(["a 2026-12-21T11:30:00.000Z", "late 2026-12-25T11:30:00.000Z"]);
  });
  it("holds one back until quiet hours end, on either side of midnight, but not an urgent one", () => {
    const evening = "2026-12-21T18:30:00Z", night = "2026-12-21T21:00:00Z"; // midnight and 2:30 AM in India
    expect(at(plan([task("e", { dueAt: evening }), task("n", { dueAt: night }), task("u", { dueAt: evening, priority: "urgent" })], zone, quiet, now)))
      .toEqual(["u 2026-12-21T17:30:00.000Z", "e 2026-12-22T01:30:00.000Z", "n 2026-12-22T01:30:00.000Z"]);
  });
  it("covers amounts in a title when they are hidden", () => {
    const rent = task("r", { title: "Pay rent ₹25,000" });
    expect(plan([rent], zone, null, now, true)[0].title).toBe("Pay rent ₹••••");
    expect(plan([rent], zone, null, now)[0].title).toBe("Pay rent ₹25,000");
  });
  it("two changes in a row leave only the last set", async () => {
    const [a, b] = [plan([task("a", {}), task("b", {})], zone, null, now), plan([task("b", {})], zone, null, now)];
    await Promise.all([planReminders(a), planReminders(b)]);
    expect(mockPlanned).toEqual(["task-b"]);
  });
});

it("opens the tasks for our own reminder only, not for a shared text the library also reports", () => {
  const run = jest.fn(), tapped = (identifier: string | null) => ({ notification: { request: { identifier } } });
  mockLast = tapped(null); onReminderTap(run)();
  expect(run).not.toHaveBeenCalled();
  mockLast = tapped("task-a"); onReminderTap(run)();
  expect(run).toHaveBeenCalledTimes(1);
});

describe("what the widgets show", () => {
  const versions: BudgetVersion[] = [{ startsOn: "2000-01-01", alreadySpent: 0, settings: { monthlySalary: 3100000, fixed: [], variable: [], savings: { mode: "percent", value: 0 }, emergencyFund: 0 } }];
  const spends = [{ amount: 150000, localDate: "2026-12-29", countsAgainstPocket: true }];
  const b = { ...budgetOn(versions, spends, "2026-12-29"), today: "2026-12-29", timezone: zone, currency: "INR", plan: versions, spends, timeline: planTimeline(versions, spends, "2026-12-29") } as unknown as BudgetData;
  const data = (hidden: boolean) => widgetData(b, [task("Pay", {})], [{ type: "income", amount: 3100000, reviewStatus: "approved" } as Transaction], hidden) as { days: Record<string, { left: string }>; tasks: unknown[]; month: { bars: number[]; income: string } };
  it("knows every day left in the month", () => {
    const d = data(false);
    expect(Object.keys(d.days)).toEqual(["2026-12-29", "2026-12-30", "2026-12-31"]);
    for (const day of ["2026-12-30", "2026-12-31"]) expect(d.days[day].left).toBe(`₹${(budgetOn(versions, spends, day).dailyAllowance / 100).toLocaleString("en-IN", { minimumFractionDigits: budgetOn(versions, spends, day).dailyAllowance % 100 ? 2 : 0 })}`);
    expect(d.tasks).toEqual([{ title: "Pay", due: "Mon 21 Dec · 6:00 PM" }]);
    expect(d.month.bars).toHaveLength(31);
    expect(d.month.bars[30]).toBe(-1);
  });
  it("covers every amount when they are hidden", () => expect(JSON.stringify(data(true))).not.toMatch(/₹\d/));
});
