import { sortNotes, type Note, type NoteInput } from "@financetask/api";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider, useQuery, useQueryClient } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { PrefsProvider } from "../lib/prefs";
import { UndoProvider } from "../lib/undo";
import { anyUnsaved } from "../lib/useLeaveWarning";
import { Notes } from "./Notes";

const api = vi.hoisted(() => ({ useNotes: vi.fn(), useSaveNote: vi.fn(), useDeleteNote: vi.fn(), useTasks: vi.fn(), useBudget: vi.fn(() => ({ data: undefined })), useProfile: vi.fn(() => ({ data: { isDemo: false, timezone: "Asia/Kolkata" } })), useApiClient: vi.fn(() => ({})) }));
vi.mock("@financetask/api", async (original) => ({ ...(await original<object>()), ...api }));
vi.mock("../ui/Shell", () => ({ Shell: ({ children, actions }: { children: React.ReactNode; actions?: React.ReactNode }) => <>{actions}{children}</> }));

const note = (id: string, title: string, body: string, pinned = false, updatedAt = "2026-12-20T10:00:00Z"): Note => ({ id, title, body, pinned, taskId: null, updatedAt });
let server: Note[], save: ReturnType<typeof vi.fn>, remove: ReturnType<typeof vi.fn>;
const pass = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
const show = async (at = "/notes") => {
  const r = render(<QueryClientProvider client={new QueryClient()}><PrefsProvider><MemoryRouter initialEntries={[at]}><UndoProvider><Notes /></UndoProvider></MemoryRouter></PrefsProvider></QueryClientProvider>);
  await pass(1);
  return r;
};
const titles = () => screen.getAllByRole("listitem").map((l) => l.querySelector("b")!.textContent);
const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

beforeEach(() => {
  vi.useFakeTimers({ now: new Date("2026-12-21T06:00:00Z") });
  localStorage.clear();
  localStorage.setItem("sb-x-auth-token", JSON.stringify({ user: { id: "u1" } }));
  window.matchMedia = ((q: string) => ({ matches: q.includes("min-width"), addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia;
  server = [note("a", "Goa trip", "Fly out on Saturday", true), note("b", "Gift ideas", "Mom: shawl. Riya: maybe a Goa weekend", false, "2026-12-21T05:00:00Z"), note("c", "", "Bike service\nNext at 11,000 km")];
  save = vi.fn(async (n: NoteInput) => { const row = { ...n, updatedAt: new Date().toISOString() }; server = [row, ...server.filter((x) => x.id !== n.id)]; return row; });
  remove = vi.fn(async () => {});
  api.useNotes.mockImplementation(() => useQuery({ queryKey: ["notes"], queryFn: () => sortNotes(server) }));
  const again = (f: (...a: never[]) => Promise<unknown>) => () => { const qc = useQueryClient(); return { mutateAsync: async (...a: never[]) => { const r = await f(...a); await qc.invalidateQueries(); return r; } }; };
  api.useSaveNote.mockImplementation(() => ({ mutateAsync: stable(useQueryClient()) }));
  api.useDeleteNote.mockImplementation(again((...a) => remove(...a)));
  api.useTasks.mockReturnValue({ data: [{ id: "t1", title: "Book flights", status: "todo" }] });
});
// The real hook gives the same function every time.
const cache = new WeakMap<object, (n: NoteInput) => Promise<Note>>();
const stable = (qc: QueryClient) => { if (!cache.has(qc)) cache.set(qc, async (n) => { const r = (await save(n)) as Note; await qc.invalidateQueries(); return r; }); return cache.get(qc)!; };
afterEach(() => { cleanup(); vi.useRealTimers(); });

it("lists pinned notes first, and finds words in titles and text", async () => {
  await show();
  expect(titles()).toEqual(["Goa trip", "Gift ideas", "Bike service"]);
  expect((screen.getByLabelText("Title") as HTMLInputElement).value).toBe("Goa trip");
  type("Search notes", "goa");
  expect(screen.getByText("2 notes mention “goa”")).toBeTruthy();
  expect(document.querySelector("mark")!.textContent).toBe("Goa");
  type("Search notes", "passport");
  expect(screen.getByText("Searched titles and text in all 3 notes.")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "New note “passport”" }));
  await pass(1);
  expect((screen.getByLabelText("Title") as HTMLInputElement).value).toBe("passport");
});
it("saves once after typing stops, and the note stays open", async () => {
  await show("/notes?note=b");
  type("Text", "Mom: sh"); type("Text", "Mom: shawl");
  expect(anyUnsaved()).toBe(true);
  await pass(900);
  expect(save).toHaveBeenCalledTimes(1);
  expect(save.mock.calls[0][0]).toMatchObject({ id: "b", title: "Gift ideas", body: "Mom: shawl" });
  expect(screen.getByText("✓ Saved 11:30 AM")).toBeTruthy();
  expect(anyUnsaved()).toBe(false);
});
it("a new note is saved once there is something in it", async () => {
  await show();
  fireEvent.click(screen.getByRole("button", { name: "New note" }));
  await pass(2000);
  expect(save).not.toHaveBeenCalled();
  type("Title", "Groceries");
  expect(titles()).toContain("Groceries");
  await pass(900);
  expect(save.mock.calls[0][0]).toMatchObject({ title: "Groceries", pinned: false });
  expect(titles()).toEqual(["Goa trip", "Groceries", "Gift ideas", "Bike service"]);
});
it("text that couldn't be saved survives a reload, and is tried again by itself", async () => {
  save.mockRejectedValue(new Error("Failed to fetch"));
  await show("/notes?note=a");
  type("Text", "New plan");
  await pass(900);
  expect(screen.getByRole("alert").textContent).toContain("Your text is safe on this device.");
  cleanup();
  await show("/notes?note=a");
  expect((screen.getByLabelText("Text") as HTMLTextAreaElement).value).toBe("New plan");
  expect(within(screen.getAllByRole("listitem")[0]).getByText("Not saved yet")).toBeTruthy();
  save.mockImplementation(async (n: NoteInput) => { const row = { ...n, updatedAt: new Date().toISOString() }; server = [row, ...server.filter((x) => x.id !== n.id)]; return row; });
  await pass(15_100);
  expect(screen.queryByRole("alert")).toBeNull();
  expect(server[0].body).toBe("New plan");
  expect(localStorage.getItem("financetask.notes")).toBeNull();
});
it("deleting saves what was typed first, and Undo brings it back", async () => {
  await show("/notes?note=b");
  type("Text", "Last words");
  fireEvent.click(screen.getByRole("button", { name: "Delete" }));
  await pass(1);
  expect(server.find((n) => n.id === "b")!.body).toBe("Last words");
  expect(remove).toHaveBeenCalledWith({ id: "b", deleted: true });
  fireEvent.click(screen.getByRole("button", { name: /^Undo/ }));
  await pass(1);
  expect(remove).toHaveBeenLastCalledWith({ id: "b", deleted: false });
});
it("a new note that can't be saved can still be deleted, and brought back", async () => {
  save.mockRejectedValue(new Error("Failed to fetch"));
  await show();
  fireEvent.click(screen.getByRole("button", { name: "New note" }));
  type("Title", "Draft");
  await pass(900);
  fireEvent.click(screen.getByRole("button", { name: "Delete" }));
  await pass(1);
  expect(titles()).not.toContain("Draft");
  expect(remove).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: /^Undo/ }));
  await pass(1);
  expect(titles()).toContain("Draft");
});
it("links a task", async () => {
  await show("/notes?note=a");
  type("Linked task", "t1");
  expect(screen.getByRole("link", { name: "Open the task" })).toBeTruthy();
  await pass(900);
  expect(save.mock.calls[0][0]).toMatchObject({ id: "a", taskId: "t1" });
});
