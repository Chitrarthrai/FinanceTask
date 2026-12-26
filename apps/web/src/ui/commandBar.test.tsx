import type { Transaction } from "@financetask/api";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { PrefsProvider } from "../lib/prefs";
import { UndoProvider } from "../lib/undo";
import { CommandBar } from "./CommandBar";
import { findPlaces } from "./places";

const api = vi.hoisted(() => ({ useBudget: vi.fn(), useCategories: vi.fn(), useTransactions: vi.fn(), useTasks: vi.fn(), useNotes: vi.fn(), useSearchTransactions: vi.fn(), useCreateTransaction: vi.fn(), useDeleteTransaction: vi.fn() }));
vi.mock("@financetask/api", async (original) => ({ ...(await original<object>()), ...api }));
const tx = (id: string, title: string, amount: number, localDate: string) => ({ id, title, amount, localDate, type: "expense", categoryId: "food", reviewStatus: "approved" }) as Transaction;
const At = () => { const l = useLocation(); return <output>{l.pathname + l.search + JSON.stringify(l.state)}</output>; };
const at = () => document.querySelector("output")!.textContent;
const create = vi.fn(), remove = vi.fn();
const show = (left = 60000) => {
  api.useBudget.mockReturnValue({ data: { today: "2026-12-21", timezone: "Asia/Kolkata", currency: "INR", remainingToday: left, health: "healthy" } });
  render(<PrefsProvider><UndoProvider><MemoryRouter><CommandBar /><At /></MemoryRouter></UndoProvider></PrefsProvider>);
  return screen.getByRole("combobox");
};
const type = (value: string) => fireEvent.change(screen.getByRole("combobox"), { target: { value } });
const key = (k: string) => fireEvent.keyDown(screen.getByRole("combobox"), { key: k });
beforeEach(() => {
  window.matchMedia = (() => ({ matches: false, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia;
  create.mockReset().mockImplementation(async (i: { id: string; title: string; amount: number }) => ({ ...tx(i.id, i.title, i.amount, "2026-12-21") }));
  remove.mockReset().mockResolvedValue(undefined);
  api.useCategories.mockReturnValue({ data: [{ id: "food", name: "Food", kind: "pocket", color: null }, { id: "rent", name: "Rent", kind: "fixed", color: null }] });
  api.useTransactions.mockReturnValue({ data: [tx("a", "Swiggy · dinner", 45000, "2026-12-20")] });
  api.useTasks.mockReturnValue({ data: [{ id: "t1", title: "Cancel Swiggy One", status: "todo", dueAt: null }] });
  api.useNotes.mockReturnValue({ data: [] });
  api.useSearchTransactions.mockImplementation((s: { text: string } | null) => ({ data: s?.text === "swiggy" ? [tx("a", "Swiggy · dinner", 45000, "2026-12-20"), tx("b", "Swiggy", 45000, "2026-12-03"), tx("c", "Swiggy · lunch", 34100, "2026-11-29"), tx("d", "Swiggy", 10000, "2025-11-01")] : s ? [] : undefined, isLoading: false, isError: false }));
  api.useCreateTransaction.mockReturnValue({ mutateAsync: create, isPending: false, isError: false });
  api.useDeleteTransaction.mockReturnValue({ mutateAsync: remove });
});
afterEach(cleanup);

it("finds in every month, with how many and how much, and in tasks", async () => {
  show();
  type("swiggy");
  const list = await screen.findByRole("group", { name: "Transactions" });
  await waitFor(() => expect(list.textContent).toContain("Transactions · 4 matches · ₹1,341.00"));
  expect(within(list).getAllByRole("option")).toHaveLength(3);
  expect(screen.getByRole("option", { name: /Cancel Swiggy One/ }).textContent).toContain("No date");
  fireEvent.click(screen.getByRole("option", { name: /Show all “swiggy” transactions/ }));
  expect(at()).toContain('/transactions{"restore":{"search":"swiggy"');
});
it("saves a draft with Enter, says what it does to today, and Undo takes it back", async () => {
  show();
  type("spent 250 on swiggy");
  expect(screen.getByText(/After saving, left today/).textContent).toBe("After saving, left today: ₹350.00");
  expect(screen.getByText("Food · guessed")).toBeTruthy();
  expect(create).not.toHaveBeenCalled();
  key("Enter");
  await waitFor(() => expect(create).toHaveBeenCalledWith(expect.objectContaining({ amount: 25000, title: "Swiggy", categoryId: "food" })));
  await waitFor(() => expect((screen.getByRole("combobox") as HTMLInputElement).value).toBe(""));
  fireEvent.click(await screen.findByRole("button", { name: /Undo/ }));
  await waitFor(() => expect(remove).toHaveBeenCalled());
});
it("a failed save keeps the draft, and trying again uses the same id", async () => {
  create.mockRejectedValueOnce(new Error("Failed to fetch"));
  show(10000);
  type("spent 250 on swiggy");
  expect(screen.getByText(/After saving, over today/).textContent).toContain("₹150.00");
  key("Enter");
  await waitFor(() => expect(create).toHaveBeenCalledTimes(1));
  await new Promise((r) => setTimeout(r, 0));
  expect((screen.getByRole("combobox") as HTMLInputElement).value).toBe("spent 250 on swiggy");
  key("Enter");
  await waitFor(() => expect(create).toHaveBeenCalledTimes(2));
  expect(create.mock.calls[1][0].id).toBe(create.mock.calls[0][0].id);
});
it("Tab opens the form instead", () => {
  show();
  type("spent 250 on zomato");
  key("Tab");
  expect(at()).toBe('/transactions{"draft":{"amount":25000,"title":"Zomato"}}');
});
it("nothing found offers examples that work", async () => {
  show();
  type("xqzv");
  expect(await screen.findByText("Nothing matches “xqzv”")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "go to reports" }));
  key("Enter");
  expect(at()).toContain("/reports");
});
it("knows the words people use for a page", () => {
  const first = (q: string) => findPlaces(q)[0]?.label;
  expect(["money", "budget", "salary", "dark", "csv", "rent", "rep", "zzz"].map(first)).toEqual(["Transactions", "Budget", "Budget", "Preferences", "Reports", "Fixed costs", "Repeats", undefined]);
});
