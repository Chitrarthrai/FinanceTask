import type { Repeat } from "@financetask/api";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { PrefsProvider } from "../lib/prefs";
import { UndoProvider } from "../lib/undo";
import { Repeats } from "./Repeats";

const api = vi.hoisted(() => ({ useBudget: vi.fn(), useProfile: vi.fn(), useCategories: vi.fn(), useRepeats: vi.fn(), useChangeRepeat: vi.fn(), useWaiting: vi.fn(() => ({ data: [] })), useApiClient: vi.fn(() => ({ auth: {} })) }));
vi.mock("@financetask/api", async (original) => ({ ...(await original<object>()), ...api }));
vi.mock("../ui/Shell", () => ({ Shell: ({ children }: { children: React.ReactNode }) => children }));

const ok = (data: unknown) => ({ data, isError: false, error: null, refetch: vi.fn() });
const repeat = (over: Partial<Repeat>): Repeat => ({ id: "rent", frequency: "monthly", nextDate: "2026-12-31", active: true, anchorDate: "2026-10-31", type: "expense", title: "Rent", amount: 2200000, categoryId: null, template: {}, ...over });
const rent = repeat({}), maid = repeat({ id: "maid", title: "Maid", amount: 400000, active: false, anchorDate: "2026-10-01", nextDate: "2026-11-01" });
const change = vi.fn(async () => {});
const show = (state?: unknown) => render(<QueryClientProvider client={new QueryClient()}><PrefsProvider><UndoProvider><MemoryRouter initialEntries={[{ pathname: "/repeats", state }]}><Repeats /></MemoryRouter></UndoProvider></PrefsProvider></QueryClientProvider>);

beforeEach(() => {
  change.mockReset().mockResolvedValue(undefined);
  window.matchMedia = ((q: string) => ({ matches: q.includes("min-width"), addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia;
  api.useBudget.mockReturnValue(ok({ today: "2026-12-26", currency: "INR", timezone: "Asia/Kolkata" }));
  api.useProfile.mockReturnValue(ok({ isDemo: false }));
  api.useCategories.mockReturnValue(ok([]));
  api.useRepeats.mockReturnValue(ok([maid, rent, repeat({ id: "pay", title: "Salary", type: "income", amount: 8500000 })]));
  api.useChangeRepeat.mockReturnValue({ mutateAsync: change, isPending: false });
});
afterEach(cleanup);

it("lists what repeats, paused ones last, with what goes in and out", () => {
  show();
  expect(screen.getAllByRole("button", { name: /^Change/ }).map((b) => b.getAttribute("aria-label"))).toEqual(["Change Rent", "Change Salary", "Change Maid"]);
  expect(screen.getAllByText("Every month on the 31st · next 31 Dec")).toHaveLength(2);
  expect(screen.getByText(/2 active, 1 paused/).textContent).toBe("₹85,000.00 in monthly · ₹22,000.00 out monthly · 2 active, 1 paused");
});
it("a new amount keeps the 31st, and Undo brings the old one back", async () => {
  show({ repeat: "rent" }); // from "Manage this repeat"
  fireEvent.change(screen.getByLabelText("Amount"), { target: { value: "23000" } });
  expect(screen.getByText(/From 31 Dec it adds/)).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Save change" }));
  expect(change).toHaveBeenCalledWith({ repeat: rent, change: { amount: 2300000, frequency: "monthly", anchorDate: "2026-10-31", nextDate: "2026-12-31" }, today: "2026-12-26" });
  fireEvent.click(await screen.findByRole("button", { name: /Undo/ }));
  await waitFor(() => expect(change).toHaveBeenLastCalledWith({ repeat: rent, change: {}, today: "2026-12-26" }));
});
it("resuming starts at the next day, not at what was missed", async () => {
  show();
  fireEvent.click(screen.getByRole("button", { name: "Resume Maid" }));
  expect(change).toHaveBeenCalledWith({ repeat: maid, change: { active: true, nextDate: "2027-01-01" }, today: "2026-12-26" });
  expect(await screen.findByText("Next on 1 Jan 2027")).toBeTruthy();
});
it("stopping asks first, and a failure says it still repeats", async () => {
  change.mockRejectedValue(new Error("Failed to fetch"));
  show();
  fireEvent.click(screen.getByRole("button", { name: "Stop Rent" }));
  const panel = screen.getByRole("complementary", { name: "Stop Rent" });
  expect(change).not.toHaveBeenCalled();
  fireEvent.click(within(panel).getByRole("button", { name: "Stop repeating" }));
  expect((await within(panel).findByRole("alert")).textContent).toBe("It still repeats. Check your connection and try again.");
});
it("a date in the past or a cleared one is refused", () => {
  show({ repeat: "rent" });
  for (const value of ["2026-12-26", ""]) {
    fireEvent.change(screen.getByLabelText("Next one on"), { target: { value } });
    fireEvent.click(screen.getByRole("button", { name: "Save change" }));
    expect(screen.getByRole("alert").textContent).toBe("Pick a day after today for the next one.");
  }
  expect(change).not.toHaveBeenCalled();
});
it("says when nothing repeats", () => {
  api.useRepeats.mockReturnValue(ok([]));
  show();
  expect(screen.getByRole("heading", { name: "Nothing repeats yet" })).toBeTruthy();
});
it("closing keeps a change that isn't saved, and Cancel drops it", () => {
  show();
  const open = () => fireEvent.click(screen.getByRole("button", { name: "Change Rent" })), amount = () => screen.getByLabelText("Amount") as HTMLInputElement;
  open();
  fireEvent.change(amount(), { target: { value: "999" } });
  fireEvent.keyDown(amount(), { key: "Escape" });
  expect(screen.getByText("· not saved")).toBeTruthy();
  open();
  expect(amount().value).toBe("999");
  fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
  open();
  expect(amount().value).toBe("22000.00");
});
it("pausing gives the focus back to the button", async () => {
  show();
  fireEvent.click(screen.getByRole("button", { name: "Pause Rent" }));
  await waitFor(() => expect(document.activeElement?.getAttribute("data-pause")).toBe("rent"));
});
