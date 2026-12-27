// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { LimitAlert, Task } from "@financetask/api";
import { MemoryRouter, useLocation } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { Bell } from "../ui/Bell";
import { RemindersProvider } from "./reminders";

const api = vi.hoisted(() => ({ useProfile: vi.fn(), useTasks: vi.fn(), useAlerts: vi.fn(), useReadAlerts: vi.fn(), useUpdateTask: vi.fn(), statusOf: () => ({ status: "todo" }) }));
vi.mock("@financetask/api", async (load) => ({ ...(await load<object>()), useApiClient: () => ({}), ...api }));
const task = (over: Partial<Task> = {}): Task => ({ id: "t", title: "Pay power bill", status: "todo", priority: "high", dueAt: "2026-12-21T12:30:00Z", description: null, remindMinutesBefore: 10, repeat: "none", categoryId: null, tags: [], notDoneReason: null, completedAt: null, createdAt: "", updatedAt: "", ...over } as Task);
const alert = (over: Partial<LimitAlert> = {}): LimitAlert => ({ id: "l", at: "2026-12-21T10:00:00Z", read: false, categoryId: "c", name: "Food", limit: 600000, spent: 612000, level: 100, month: "2026-12", ...over });
const At = () => <output data-testid="at">{useLocation().pathname}</output>;
const show = () => render(<MemoryRouter><RemindersProvider><Bell /><At /></RemindersProvider></MemoryRouter>);
const me = (quietHours: object | null) => api.useProfile.mockReturnValue({ data: { timezone: "Asia/Kolkata", currency: "INR", quietHours } });
const card = () => screen.queryByRole("region", { name: "Reminder" });
const update = vi.fn(), read = vi.fn();

beforeEach(() => {
  vi.useFakeTimers({ now: new Date("2026-12-21T12:19:50Z") });
  localStorage.clear(); vi.clearAllMocks();
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) { this.open = true; };
  me(null);
  update.mockResolvedValue({});
  api.useTasks.mockReturnValue({ data: [task()] });
  api.useAlerts.mockReturnValue({ data: [] });
  api.useReadAlerts.mockReturnValue({ mutate: read });
  api.useUpdateTask.mockReturnValue({ mutateAsync: update, isPending: false });
});
afterEach(() => { cleanup(); vi.useRealTimers(); });
const wait = (ms: number) => act(() => vi.advanceTimersByTime(ms));

it("comes up at its moment, and snoozing brings it back an hour later", () => {
  show();
  expect(card()).toBeNull();
  wait(15_000);
  expect(card()?.textContent).toMatch(/Pay power bill.*Due at 6:00 PM/);
  expect(screen.getByRole("button", { name: "Notifications, 1 new" })).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Snooze 1 hour" }));
  expect(card()).toBeNull();
  expect(screen.getByRole("button", { name: "Notifications, nothing new" })).toBeTruthy();
  wait(59 * 60_000);
  expect(card()).toBeNull();
  wait(2 * 60_000);
  expect(card()).toBeTruthy();
});
it("a dismissed reminder stays away after a reload, but is in the list; a moved task reminds again", () => {
  show();
  wait(15_000);
  fireEvent.click(screen.getByRole("button", { name: "Dismiss" }));
  cleanup();
  show();
  expect(card()).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: /^Notifications/ }));
  expect(screen.getByText("Earlier")).toBeTruthy();
  fireEvent.click(screen.getByText("Pay power bill"));
  expect(screen.getByTestId("at").textContent).toBe("/tasks");
  cleanup();
  api.useTasks.mockReturnValue({ data: [task({ remindMinutesBefore: 60 })] });
  show();
  expect(card()).toBeTruthy();
});
it("Done finishes the task, and a failure says so", async () => {
  update.mockRejectedValueOnce(new Error("no"));
  show();
  wait(15_000);
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Done" })); });
  expect(card()?.textContent).toMatch(/Not saved/);
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Done" })); });
  expect(update).toHaveBeenLastCalledWith({ id: "t", patch: { status: "done" } });
});
it("one that came hours before the page was opened only waits in the bell", () => {
  vi.setSystemTime(new Date("2026-12-21T15:00:00Z"));
  show();
  expect(card()).toBeNull();
  expect(screen.getByRole("button", { name: "Notifications, 1 new" })).toBeTruthy();
});
it("quiet hours hold it back until they end, except for urgent tasks that may pass", () => {
  me({ from: "17:00", until: "19:00", urgent: true });
  show();
  wait(15_000);
  expect(card()).toBeNull();
  expect(screen.getByRole("button", { name: "Notifications, 1 new" })).toBeTruthy();
  wait(70 * 60_000);
  expect(card()).toBeTruthy();
  cleanup();
  vi.setSystemTime(new Date("2026-12-21T12:25:00Z"));
  api.useTasks.mockReturnValue({ data: [task({ priority: "urgent" })] });
  show();
  expect(card()).toBeTruthy();
});
it("a limit reached now comes up; one from before only waits in the bell", () => {
  api.useTasks.mockReturnValue({ data: [] });
  api.useAlerts.mockReturnValue({ data: [alert()] });
  show();
  expect(card()).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Notifications, 1 new" }));
  expect(screen.getByText("Food went over its limit")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Mark all read" }));
  expect(read).toHaveBeenCalledWith(["l"]);
  api.useAlerts.mockReturnValue({ data: [alert({ id: "n", name: "Fun", level: 80, spent: 500000 }), alert({ read: true })] });
  wait(15_000);
  expect(card()?.textContent).toMatch(/Fun passed 80% of its limit/);
});
