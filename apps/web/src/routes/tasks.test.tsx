import type { Task } from "@financetask/api";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { PrefsProvider } from "../lib/prefs";
import { RowDraftsProvider } from "../lib/rowDrafts";
import { TaskEditsProvider } from "../lib/taskEdits";
import { UndoProvider } from "../lib/undo";
import { Tasks } from "./Tasks";

const api = vi.hoisted(() => ({ useBudget: vi.fn(), useProfile: vi.fn(), useTransactions: vi.fn(), useCategories: vi.fn(), useTasks: vi.fn(), useTasksDue: vi.fn(), useCreateTask: vi.fn(), useUpdateTask: vi.fn(), useNotDone: vi.fn(), useDeleteTask: vi.fn(), useWaiting: vi.fn(() => ({ data: [] })), useApiClient: vi.fn(() => ({ auth: {} })) }));
vi.mock("@financetask/api", async (original) => ({ ...(await original<object>()), ...api }));

const ok = (data: unknown) => ({ data, isError: false, error: null, refetch: vi.fn() });
const mutation = (mutateAsync = vi.fn(async () => undefined as unknown)) => ({ mutateAsync, reset: vi.fn(), isPending: false, error: null, variables: undefined });
const task = (over: Partial<Task>): Task => ({ id: "a", title: "Book dentist", status: "todo", priority: "high", dueAt: null, description: null, remindMinutesBefore: null, repeat: "none", categoryId: null, tags: [], notDoneReason: null, completedAt: null, updatedAt: "2026-12-20T05:00:00Z", followsId: null, ...over });
const list = [
  task({ id: "late", dueAt: "2026-12-19T11:30:00Z" }),
  task({ id: "bill", title: "Pay electricity bill", dueAt: "2026-12-21T12:30:00Z", status: "in_progress", repeat: "monthly", tags: ["home"] }),
  task({ id: "goa", title: "Plan Goa trip budget", priority: "low" }),
  task({ id: "gym", title: "Gym · leg day", status: "not_done", notDoneReason: "No time", dueAt: "2026-12-20T01:30:00Z" }),
  task({ id: "gym2", title: "Gym · leg day", dueAt: "2026-12-22T01:30:00Z", followsId: "gym" }),
  task({ id: "water", title: "Water plants", status: "done", completedAt: "2026-12-21T03:00:00Z", dueAt: "2026-12-21T02:30:00Z" }),
];
const screenIs = (wide: boolean) => { window.matchMedia = ((q: string) => ({ matches: wide && q.includes("min-width"), addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia; };
const show = (at = "/tasks?view=board", state?: unknown) => render(<QueryClientProvider client={new QueryClient()}><PrefsProvider><RowDraftsProvider><TaskEditsProvider><UndoProvider><MemoryRouter initialEntries={[{ pathname: at.split("?")[0], search: at.includes("?") ? `?${at.split("?")[1]}` : "", state }]}><Tasks /></MemoryRouter></UndoProvider></TaskEditsProvider></RowDraftsProvider></PrefsProvider></QueryClientProvider>);

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-21T06:00:00Z") });
  screenIs(true);
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute("open", ""); };
  api.useBudget.mockReturnValue(ok(undefined));
  api.useProfile.mockReturnValue(ok({ timezone: "Asia/Kolkata", isDemo: false, fullName: null }));
  api.useTransactions.mockReturnValue(ok([]));
  api.useCategories.mockReturnValue(ok([{ id: "c", name: "Bills", kind: "pocket", color: null }]));
  api.useTasks.mockReturnValue(ok(list));
  api.useTasksDue.mockReturnValue(ok(list.filter((t) => t.dueAt)));
  for (const h of [api.useCreateTask, api.useUpdateTask, api.useNotDone, api.useDeleteTask]) h.mockReturnValue(mutation());
});
afterEach(() => { cleanup(); vi.useRealTimers(); localStorage.clear(); });
const region = (name: string) => screen.getByRole("region", { name });

it("the board sorts tasks into columns, and says what a task was rescheduled to", () => {
  show();
  expect(within(region("To do")).getByText("3")).toBeTruthy();
  expect(within(region("To do")).getByText(/Overdue · Sat 19 Dec/)).toBeTruthy();
  expect(within(region("In progress")).getByText(/Today · 6:00 PM/)).toBeTruthy();
  expect(within(region("Done")).getByText(/Done today/)).toBeTruthy();
  expect(within(region("Not done")).getByText("Reason: No time · rescheduled to 22 Dec")).toBeTruthy();
});
it("moves a card from its menu, and Undo puts it back", async () => {
  const update = mutation();
  api.useUpdateTask.mockReturnValue(update);
  show();
  fireEvent.change(screen.getByLabelText("Move “Book dentist” to"), { target: { value: "in_progress" } });
  expect(update.mutateAsync).toHaveBeenCalledWith({ id: "late", patch: { status: "in_progress" } });
  fireEvent.click(await screen.findByRole("button", { name: /Undo/ }));
  await waitFor(() => expect(update.mutateAsync).toHaveBeenLastCalledWith({ id: "late", patch: { status: "todo" } }));
});
it("Not done needs a reason, and offers the next day at the same time", async () => {
  const save = mutation();
  api.useNotDone.mockReturnValue(save);
  show();
  fireEvent.change(screen.getByLabelText("Move “Book dentist” to"), { target: { value: "not_done" } });
  const dialog = screen.getByRole("dialog", { name: "Why wasn't it done?" });
  fireEvent.click(within(dialog).getByRole("button", { name: "Save & reschedule" }));
  expect(within(dialog).getByRole("alert").textContent).toBe("Pick a reason.");
  fireEvent.click(within(dialog).getByRole("radio", { name: "Blocked" }));
  fireEvent.change(within(dialog).getByLabelText("Note (optional)"), { target: { value: "Clinic closed" } });
  fireEvent.click(within(dialog).getByRole("button", { name: "Save & reschedule" }));
  // 5 PM in India on the 22nd
  expect(save.mutateAsync).toHaveBeenCalledWith({ task: expect.objectContaining({ id: "late" }), reason: "Blocked: Clinic closed", newDue: "2026-12-22T11:30:00.000Z" });
  expect(await screen.findByText("Back on your list for Tue 22 Dec")).toBeTruthy();
});
it("a repeating task says when its next one comes instead of asking for a day", () => {
  show();
  fireEvent.change(screen.getByLabelText("Move “Pay electricity bill” to"), { target: { value: "not_done" } });
  expect(screen.getByText(/The next one, Thu 21 Jan, is added by itself\./)).toBeTruthy();
  expect(screen.queryByLabelText("New date")).toBeNull();
});
it("the list groups open tasks, keeps today's finished ones, and ticks", () => {
  const update = mutation();
  api.useUpdateTask.mockReturnValue(update);
  show("/tasks?view=list");
  expect(within(region("Overdue")).getByText(/2 days late/)).toBeTruthy();
  expect(within(region("Today")).getByRole("button", { name: "Mark “Water plants” not finished" })).toBeTruthy();
  expect(within(region("No date")).getByText(/Someday/)).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Mark “Pay electricity bill” done" }));
  expect(update.mutateAsync).toHaveBeenCalledWith({ id: "bill", patch: { status: "done" } });
});
it("edits save by themselves; an empty title is never sent, and a failure can be tried again", async () => {
  const update = mutation(vi.fn().mockRejectedValueOnce(new Error("Failed to fetch")).mockResolvedValue(undefined));
  api.useUpdateTask.mockReturnValue(update);
  show();
  fireEvent.click(within(region("In progress")).getByText("Pay electricity bill"));
  const panel = screen.getByRole("complementary", { name: "Edit task" });
  fireEvent.change(within(panel).getByLabelText("Title"), { target: { value: "" } });
  expect(within(panel).getByText(/Give it a title/)).toBeTruthy();
  await act(() => new Promise((r) => setTimeout(r, 800)));
  expect(update.mutateAsync).not.toHaveBeenCalled();
  fireEvent.change(within(panel).getByLabelText("Title"), { target: { value: "Pay power bill" } });
  fireEvent.click(within(panel).getByRole("button", { name: "No date" })); // a repeat needs a date
  expect(await within(panel).findByText("Not saved", {}, { timeout: 2000 })).toBeTruthy();
  const patch = { title: "Pay power bill", dueAt: null, repeat: "none", remindMinutesBefore: null };
  expect(update.mutateAsync).toHaveBeenCalledWith({ id: "bill", patch });
  fireEvent.click(within(panel).getByRole("button", { name: "Try again" }));
  expect(await within(panel).findByText("✓ Saved")).toBeTruthy();
  expect(update.mutateAsync).toHaveBeenCalledTimes(2);
});
it("adds a task and stays open for the next one; a second try uses the same id", async () => {
  const create = mutation(vi.fn().mockRejectedValueOnce(new Error("Failed to fetch")).mockImplementation(async ({ id, input }: { id: string; input: { title: string } }) => task({ id, title: input.title })));
  api.useCreateTask.mockReturnValue(create);
  show("/tasks", { newTask: { title: "Buy milk" } });
  const panel = await screen.findByRole("complementary", { name: "New task" });
  fireEvent.click(within(panel).getByRole("button", { name: "Tomorrow" }));
  fireEvent.click(within(panel).getByRole("button", { name: "+ Tag" }));
  fireEvent.change(within(panel).getByLabelText("New tag"), { target: { value: "#Shop" } });
  fireEvent.keyDown(within(panel).getByLabelText("New tag"), { key: "Enter" });
  fireEvent.click(within(panel).getByRole("button", { name: "Add task" }));
  await waitFor(() => expect(create.mutateAsync).toHaveBeenCalledTimes(1));
  fireEvent.click(within(panel).getByRole("button", { name: "Add task" }));
  expect(await within(panel).findByText(/Added “Buy milk”/)).toBeTruthy();
  const [first, second] = create.mutateAsync.mock.calls as unknown as [{ id: string; input: object }][];
  expect(second[0].id).toBe(first[0].id);
  expect(second[0].input).toMatchObject({ title: "Buy milk", tags: ["shop"], dueAt: "2026-12-22T18:29:00.000Z" }); // the whole day in India
  expect((within(panel).getByLabelText("Title") as HTMLInputElement).value).toBe("");
});
it("the calendar shows each task on its day in the user's time zone", () => {
  show("/tasks?view=calendar&month=2026-12");
  const add = screen.getByRole("button", { name: /^Add a task on Tuesday,? 22 December 2026$/ });
  expect(within(add.parentElement!).getByText("Gym · leg day")).toBeTruthy(); // 01:30 UTC is 7 AM there
  fireEvent.click(add);
  expect((screen.getByLabelText("Due date") as HTMLInputElement).value).toBe("2026-12-22");
});
it("filters say what they hide, and a delete can be undone", async () => {
  const remove = mutation();
  api.useDeleteTask.mockReturnValue(remove);
  show();
  fireEvent.change(screen.getByLabelText("Search tasks"), { target: { value: "goa" } });
  fireEvent.change(screen.getByLabelText("Priority"), { target: { value: "urgent" } });
  expect(screen.getByRole("heading", { name: "No tasks match “goa” in Urgent priority" })).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Show it" }));
  fireEvent.click(screen.getByText("Plan Goa trip budget"));
  fireEvent.click(screen.getByRole("button", { name: "Delete" }));
  fireEvent.click(await screen.findByRole("button", { name: /Undo/ }));
  await waitFor(() => expect(remove.mutateAsync).toHaveBeenLastCalledWith({ id: "goa", deleted: false }));
});
it("says when there is nothing, and when it couldn't load", () => {
  api.useTasks.mockReturnValue(ok([]));
  show("/tasks?view=list");
  expect(screen.getByRole("heading", { name: "No tasks yet" })).toBeTruthy();
  cleanup();
  api.useTasks.mockReturnValue({ ...ok(undefined), isError: true, error: new Error("Failed to fetch") });
  show("/tasks?view=list");
  expect(screen.getByRole("heading", { name: "Couldn't load your tasks" })).toBeTruthy();
});
