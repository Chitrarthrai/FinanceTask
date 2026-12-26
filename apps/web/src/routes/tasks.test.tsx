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
const task = (over: Partial<Task>): Task => ({ id: "a", title: "Book dentist", status: "todo", priority: "high", dueAt: null, description: null, remindMinutesBefore: null, repeat: "none", categoryId: null, tags: [], notDoneReason: null, completedAt: null, updatedAt: "2026-12-20T05:00:00Z", followsId: null, seriesAnchor: null, ...over });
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
const moveTo = (title: string, to: string) => { fireEvent.click(screen.getByRole("button", { name: `Move “${title}”` })); fireEvent.click(screen.getByRole("menuitem", { name: to })); };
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
  moveTo("Book dentist", "In progress");
  expect(update.mutateAsync).toHaveBeenCalledWith({ id: "late", patch: { status: "in_progress" } });
  fireEvent.click(await screen.findByRole("button", { name: /Undo/ }));
  await waitFor(() => expect(update.mutateAsync).toHaveBeenLastCalledWith({ id: "late", patch: { status: "todo" } }));
});
it("Not done needs a reason, and offers the next day at the same time", async () => {
  const save = mutation();
  api.useNotDone.mockReturnValue(save);
  show();
  moveTo("Book dentist", "Not done…");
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
  moveTo("Pay electricity bill", "Not done…");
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
it("adds a task without waiting, loses nothing typed meanwhile, and a second try uses the same id", async () => {
  const create = mutation(vi.fn().mockRejectedValueOnce(new Error("Failed to fetch")).mockImplementation(async ({ id }: { id: string }) => task({ id })));
  api.useCreateTask.mockReturnValue(create);
  show("/tasks", { newTask: { title: "Buy milk" } });
  const panel = await screen.findByRole("complementary", { name: "New task" });
  fireEvent.click(within(panel).getByRole("button", { name: "Tomorrow" }));
  fireEvent.click(within(panel).getByRole("button", { name: "+ Tag" }));
  fireEvent.change(within(panel).getByLabelText("New tag"), { target: { value: "#Shop" } });
  fireEvent.keyDown(within(panel).getByLabelText("New tag"), { key: "Enter" });
  fireEvent.click(within(panel).getByRole("button", { name: "Add task" }));
  const title = within(panel).getByLabelText("Title") as HTMLInputElement;
  expect(title.value).toBe("");
  fireEvent.change(title, { target: { value: "Call mum" } });
  fireEvent.click(within(panel).getByRole("button", { name: "Close" }));
  expect((await screen.findByRole("alert")).textContent).toMatch(/^“Buy milk” isn't on your list yet/); // also with the panel gone
  fireEvent.click(screen.getByRole("button", { name: "Save again" }));
  await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
  const [first, second] = create.mutateAsync.mock.calls as unknown as [{ id: string; input: object }][];
  expect(second[0].id).toBe(first[0].id);
  expect(second[0].input).toMatchObject({ title: "Buy milk", tags: ["shop"], dueAt: "2026-12-22T18:29:00.000Z" }); // the whole day in India
});
it("typing a date saves nothing until the year is whole", async () => {
  const update = mutation();
  api.useUpdateTask.mockReturnValue(update);
  show();
  fireEvent.click(within(region("In progress")).getByText("Pay electricity bill"));
  const due = screen.getByLabelText("Due date");
  for (const value of ["0002-01-05", "0020-01-05", "0202-01-05"]) fireEvent.change(due, { target: { value } });
  fireEvent.blur(due);
  expect(screen.getByRole("alert").textContent).toBe("Check the year.");
  await act(() => new Promise((r) => setTimeout(r, 800)));
  expect(update.mutateAsync).not.toHaveBeenCalled();
  fireEvent.change(due, { target: { value: "2027-01-05" } });
  await waitFor(() => expect(update.mutateAsync).toHaveBeenCalledWith({ id: "bill", patch: { dueAt: "2027-01-05T12:30:00.000Z" } }), { timeout: 2000 });
});
it("a half-typed date keeps the time and the repeat, and stops a new task", async () => {
  const update = mutation(), create = mutation();
  api.useUpdateTask.mockReturnValue(update);
  api.useCreateTask.mockReturnValue(create);
  show();
  fireEvent.click(within(region("In progress")).getByText("Pay electricity bill"));
  const half = (el: HTMLElement) => { Object.defineProperty(el, "validity", { value: { badInput: true }, configurable: true }); fireEvent.change(el, { target: { value: "" } }); };
  half(screen.getByLabelText("Due date"));
  await act(() => new Promise((r) => setTimeout(r, 800)));
  expect(update.mutateAsync).not.toHaveBeenCalled();
  expect((screen.getByLabelText("Repeat") as HTMLSelectElement).value).toBe("monthly");
  fireEvent.click(screen.getByRole("button", { name: "+ New task" }));
  fireEvent.change(screen.getByLabelText("Title"), { target: { value: "Rent" } });
  fireEvent.click(screen.getByRole("button", { name: "Today" }));
  half(screen.getByLabelText("Due date"));
  fireEvent.click(screen.getByRole("button", { name: "Add task" }));
  expect(screen.getByText("Finish the date, or clear it.")).toBeTruthy();
  expect(create.mutateAsync).not.toHaveBeenCalled();
});
it("a stored date from the year 202 doesn't take the page down", () => {
  api.useTasks.mockReturnValue(ok([task({ dueAt: "0202-01-05T04:30:00Z" })]));
  show();
  expect(screen.getByText("Book dentist")).toBeTruthy();
  cleanup();
  show("/tasks?view=list");
  expect(within(region("Overdue")).getByText("Book dentist")).toBeTruthy();
});
it("Undo brings back the day it was finished, and takes the rescheduled copy away", async () => {
  const update = mutation();
  api.useUpdateTask.mockReturnValue(update);
  const before = { status: "done", completedAt: "2026-12-21T03:00:00Z" };
  show();
  moveTo("Water plants", "To do");
  fireEvent.click(await screen.findByRole("button", { name: /Undo/ }));
  await waitFor(() => expect(update.mutateAsync).toHaveBeenLastCalledWith({ id: "water", patch: before }));
  update.mutateAsync.mockClear();
  moveTo("Water plants", "Not done…");
  fireEvent.click(screen.getByRole("radio", { name: "No time" }));
  fireEvent.click(screen.getByRole("button", { name: "Save & reschedule" }));
  await screen.findByText("Not done: “Water plants”");
  fireEvent.click(screen.getByRole("button", { name: /Undo/ }));
  await waitFor(() => expect(update.mutateAsync.mock.calls).toEqual([[{ id: "water", patch: { status: "todo" } }], [{ id: "water", patch: before }]]));
});
it("Undo of a rescheduled task's move plans its new day again", async () => {
  const save = mutation();
  api.useNotDone.mockReturnValue(save);
  api.useTasks.mockReturnValue(ok([task({ id: "x", status: "not_done", notDoneReason: "No time" }), task({ id: "y", title: "Copy", followsId: "x", dueAt: "2026-12-22T01:30:00Z" })]));
  show();
  moveTo("Book dentist", "To do");
  fireEvent.click(await screen.findByRole("button", { name: /Undo/ }));
  await waitFor(() => expect(save.mutateAsync).toHaveBeenCalledWith({ task: expect.objectContaining({ id: "x" }), reason: "No time", newDue: "2026-12-22T01:30:00Z" }));
});
it("searching says where a closed task is, and which month another one is in", () => {
  show("/tasks?view=list");
  fireEvent.change(screen.getByLabelText("Search tasks"), { target: { value: "leg" } });
  expect(within(region("Upcoming")).getByText("Gym · leg day")).toBeTruthy();
  api.useTasks.mockReturnValue(ok([...list, task({ id: "inv", title: "File invoice", status: "done", completedAt: "2026-12-18T05:00:00Z" })]));
  fireEvent.change(screen.getByLabelText("Search tasks"), { target: { value: "invoice" } });
  expect(screen.getByRole("heading", { name: "No open tasks match “invoice”" })).toBeTruthy();
  expect(screen.getByText("“File invoice” is in Done.")).toBeTruthy();
  cleanup();
  api.useTasksDue.mockReturnValue(ok([]));
  show("/tasks?view=calendar&month=2027-02");
  fireEvent.change(screen.getByLabelText("Search tasks"), { target: { value: "dentist" } });
  expect(screen.getByRole("heading", { name: "No tasks match “dentist” in February 2027" })).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Go to December 2026" }));
  expect(screen.getByRole("heading", { name: /December 2026/ })).toBeTruthy();
});
it("Overdue leaves out what is closed, and a repeat from the 31st goes back to the 31st", () => {
  api.useTasks.mockReturnValue(ok([...list, task({ id: "rent", title: "Rent", dueAt: "2027-02-28T04:30:00Z", repeat: "monthly", seriesAnchor: "2027-01-31" })]));
  show();
  moveTo("Rent", "Not done…");
  expect(screen.getByText(/The next one, Wed 31 Mar, is added by itself/)).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
  fireEvent.change(screen.getByLabelText("Due"), { target: { value: "overdue" } });
  expect(screen.getByText("Book dentist")).toBeTruthy();
  expect(screen.queryByText("Gym · leg day")).toBeNull();
});
it("the move menu only points with the arrows, and focus follows the task", async () => {
  const update = mutation();
  api.useUpdateTask.mockReturnValue(update);
  show();
  fireEvent.click(screen.getByRole("button", { name: "Move “Book dentist”" }));
  const menu = screen.getByRole("menu");
  expect(document.activeElement).toBe(within(menu).getByRole("menuitem", { name: "In progress" }));
  fireEvent.keyDown(menu, { key: "ArrowDown" });
  expect(document.activeElement).toBe(within(menu).getByRole("menuitem", { name: "Done" }));
  expect(update.mutateAsync).not.toHaveBeenCalled();
  fireEvent.keyDown(menu, { key: "Escape" });
  expect(document.activeElement).toBe(screen.getByRole("button", { name: "Move “Book dentist”" }));
  fireEvent.click(screen.getByText("Book dentist"));
  expect(document.activeElement).toBe(screen.getByRole("heading", { name: "Edit task" }));
  fireEvent.keyDown(document.activeElement!, { key: "Escape" });
  expect(screen.queryByRole("complementary", { name: "Edit task" })).toBeNull();
  await waitFor(() => expect(document.activeElement?.textContent).toContain("Book dentist"));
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
