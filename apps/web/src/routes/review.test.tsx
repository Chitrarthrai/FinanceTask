import type { Category, Transaction, Waiting } from "@financetask/api";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { PrefsProvider } from "../lib/prefs";
import { KeptProvider } from "../lib/kept";
import { UndoProvider } from "../lib/undo";
import { anyUnsaved } from "../lib/useLeaveWarning";
import { Review } from "./Review";

const api = vi.hoisted(() => ({ useBudget: vi.fn(), useProfile: vi.fn(), useTransactions: vi.fn(), useCategories: vi.fn(), useWaiting: vi.fn(), usePayees: vi.fn(), useTwins: vi.fn(), useDecide: vi.fn(), useUndecide: vi.fn(), useDeleteTransaction: vi.fn(), useApiClient: vi.fn(() => ({ auth: {} })) }));
vi.mock("@financetask/api", async (original) => ({ ...(await original<object>()), ...api }));

const ok = (data: unknown) => ({ data, isError: false, error: null, refetch: vi.fn() });
const mutation = (mutateAsync: (...a: never[]) => Promise<unknown> = async () => ({ remembered: false })) => ({ mutateAsync: vi.fn(mutateAsync), reset: vi.fn(), isPending: false, isError: false, error: null });
const row = (over: Partial<Waiting>): Waiting => ({ id: "w1", type: "expense", amount: 45000, title: "Swiggy", categoryId: "food", occurredAt: "2026-12-03T14:44:00Z", localDate: "2026-12-03", source: "shared_sms", reviewStatus: "pending", paymentMethod: "upi", notes: null, receiptPath: null, recurringRuleId: null, rawText: "HDFC Bank: Rs 450.00 debited from a/c **1234 on 03-Dec to VPA swiggy@icici.", ...over });
const cats = [{ id: "food", name: "Food", kind: "pocket" }, { id: "fun", name: "Fun", kind: "pocket" }, { id: "pay", name: "Salary", kind: "income" }] as Category[];

const show = (at = "/review") => render(<QueryClientProvider client={new QueryClient()}><PrefsProvider><UndoProvider><MemoryRouter initialEntries={[at]}><Review /></MemoryRouter></UndoProvider></PrefsProvider></QueryClientProvider>);
let decide: ReturnType<typeof mutation>;
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-21T06:00:00Z") });
  window.matchMedia = ((q: string) => ({ matches: q.includes("min-width"), addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia;
  api.useBudget.mockReturnValue(ok({ today: "2026-12-21", timezone: "Asia/Kolkata", currency: "INR", timeline: [], health: "unconfigured", poolRemaining: 0, remainingToday: 0 }));
  api.useProfile.mockReturnValue(ok({ isDemo: false }));
  api.useTransactions.mockReturnValue(ok([{ ...row({ id: "old", title: "BigBasket", categoryId: "food", reviewStatus: "approved" }) }]));
  api.useCategories.mockReturnValue(ok(cats));
  api.useWaiting.mockReturnValue(ok([row({})]));
  api.usePayees.mockReturnValue(ok([]));
  api.useTwins.mockReturnValue(ok([]));
  decide = mutation();
  api.useDecide.mockReturnValue(decide);
  api.useUndecide.mockReturnValue(mutation(async () => undefined));
  api.useDeleteTransaction.mockReturnValue(mutation(async () => undefined));
});
afterEach(() => { cleanup(); vi.useRealTimers(); localStorage.clear(); });
const paste = (text: string) => { fireEvent.change(screen.getByLabelText("Paste a bank SMS"), { target: { value: text } }); fireEvent.click(screen.getByRole("button", { name: "Read it" })); return screen.getByRole("region", { name: "Pasted bank SMS" }); };
const value = (el: HTMLElement, label: string) => (within(el).getByLabelText(label) as HTMLInputElement).value;

it("approves a shared SMS with its corrected details, remembers the name, and can undo", async () => {
  const undecide = mutation(async () => undefined);
  api.useUndecide.mockReturnValue(undecide);
  show();
  const card = screen.getByRole("region", { name: "Shared bank SMS" });
  fireEvent.change(within(card).getByLabelText("Amount"), { target: { value: "460" } });
  fireEvent.click(within(card).getByRole("button", { name: "Approve" }));
  await waitFor(() => expect(decide.mutateAsync).toHaveBeenCalled());
  expect(decide.mutateAsync.mock.calls[0]).toEqual([{ waiting: row({}), input: expect.objectContaining({ amount: 46000, title: "Swiggy", occurredAt: "2026-12-03T14:44:00.000Z" }), payee: { upiId: "swiggy@icici", name: "Swiggy", categoryId: "food" } }]);
  fireEvent.click(await screen.findByRole("button", { name: /Undo/ }));
  await waitFor(() => expect(undecide.mutateAsync).toHaveBeenCalledWith(row({})));
});
it("reads a pasted SMS, and saves it only on Approve", async () => {
  show();
  const card = paste("ICICI: INR 1,286.00 spent on Card XX4417 at BIGBASKET on 20-Dec-26.");
  expect([value(card, "Amount"), value(card, "Shop or person"), value(card, "Date"), value(card, "Category"), value(card, "Paid with")]).toEqual(["1286.00", "BigBasket", "2026-12-20", "food", "card"]);
  expect(decide.mutateAsync).not.toHaveBeenCalled();
  fireEvent.click(within(card).getByRole("button", { name: "Approve" }));
  await waitFor(() => expect(decide.mutateAsync).toHaveBeenCalledWith({ waiting: null, input: expect.objectContaining({ amount: 128600, title: "BigBasket", categoryId: "food", id: expect.any(String) }), payee: undefined }));
});
it("a message it can't read is filled in by hand", async () => {
  show();
  const card = paste("Dear Customer, your A/c XX4417 has been debited. Avl Bal is available in the app.");
  expect(within(card).getByText("Couldn't find a payment in this message")).toBeTruthy();
  fireEvent.click(within(card).getByRole("button", { name: "Add with these details" }));
  expect(within(card).getByRole("alert").textContent).toContain("Say what it was");
  expect(decide.mutateAsync).not.toHaveBeenCalled();
});
it("asks for a name for a UPI ID, and uses the one it knows", () => {
  const { unmount } = show();
  const sms = "ICICI Bank Acct XX902 debited for Rs 60.00 on 20-Dec-26; paytmqr2810@paytm credited. UPI:6355";
  expect(within(paste(sms)).getByText("It has a UPI ID, not a name")).toBeTruthy();
  unmount();
  api.usePayees.mockReturnValue(ok([{ upiId: "paytmqr2810@paytm", name: "Chai stall", categoryId: "food" }]));
  show();
  expect(value(paste(sms), "Shop or person")).toBe("Chai stall");
});
it("a likely repeat makes rejecting the main choice", () => {
  api.useTwins.mockReturnValue(ok([{ ...row({ id: "typed", source: "manual", reviewStatus: "approved" }) } as Transaction]));
  show();
  expect(screen.getByText(/You already have/).textContent).toContain("₹450.00 · Swiggy on 3 Dec");
  fireEvent.click(screen.getByRole("button", { name: "Same one · reject this" }));
  expect(decide.mutateAsync).toHaveBeenCalledWith({ waiting: row({}), input: null });
});
it("a failure keeps the card and what was typed; an empty queue says so", async () => {
  api.useDecide.mockReturnValue(mutation(async () => { throw new Error("Failed to fetch"); }));
  const { unmount } = show();
  fireEvent.change(screen.getByLabelText("Shop or person"), { target: { value: "Swiggy Genie" } });
  fireEvent.click(screen.getByRole("button", { name: "Approve" }));
  expect(await screen.findByText("Not added. Check your connection and try again.")).toBeTruthy();
  expect((screen.getByLabelText("Shop or person") as HTMLInputElement).value).toBe("Swiggy Genie");
  unmount();
  api.useWaiting.mockReturnValue(ok([]));
  show();
  expect(screen.getByRole("heading", { name: "Nothing to review" })).toBeTruthy();
});
it("what was pasted or changed is still there after leaving the page, and counts as unsaved", async () => {
  const page = (on: boolean) => <QueryClientProvider client={new QueryClient()}><PrefsProvider><KeptProvider><UndoProvider><MemoryRouter>{on && <Review />}</MemoryRouter></UndoProvider></KeptProvider></PrefsProvider></QueryClientProvider>;
  const { rerender } = render(page(true));
  fireEvent.change(within(screen.getByRole("region", { name: "Shared bank SMS" })).getByLabelText("Amount"), { target: { value: "470.50" } });
  paste("Rs 100 debited from a/c **1 to ZEPTO on 20-12-26");
  rerender(page(false));
  await waitFor(() => expect(anyUnsaved()).toBe(true));
  rerender(page(true));
  expect(value(screen.getByRole("region", { name: "Pasted bank SMS" }), "Amount")).toBe("100.00");
  fireEvent.click(within(screen.getByRole("navigation", { name: "Waiting" })).getByRole("button", { name: /Swiggy/ }));
  const card = screen.getByRole("region", { name: "Shared bank SMS" });
  expect(value(card, "Amount")).toBe("470.50");
  fireEvent.change(within(card).getByLabelText("Amount"), { target: { value: "450.00" } });
  fireEvent.click(within(screen.getByRole("navigation", { name: "Waiting" })).getByRole("button", { name: /Zepto/ }));
  fireEvent.click(screen.getByRole("button", { name: "Discard" }));
  await waitFor(() => expect(anyUnsaved()).toBe(false));
});
