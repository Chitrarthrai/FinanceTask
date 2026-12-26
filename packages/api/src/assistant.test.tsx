// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { BudgetVersion } from "@financetask/core";
import { useAssistant, type Scan } from "./assistant";

const invoke = vi.hoisted(() => vi.fn());
const job = vi.hoisted(() => ({ add: vi.fn(), remove: vi.fn(), task: vi.fn(), untask: vi.fn(), receipt: vi.fn() }));
vi.mock("./hooks", async () => {
  const { budgetOn } = await vi.importActual<typeof import("@financetask/core")>("@financetask/core");
  const versions: BudgetVersion[] = [{ startsOn: "2000-01-01", alreadySpent: 0, settings: { monthlySalary: 3100000, fixed: [], variable: [], savings: { mode: "percent", value: 0 }, emergencyFund: 0 } }];
  const today = new Date().toISOString().slice(0, 10);
  const b = { ...budgetOn(versions, [], today), today, timezone: "UTC", currency: "INR", settings: {} };
  const usage = { from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { count: 4 }, error: null }) }) }) }), functions: { invoke } };
  const of = (mutateAsync: unknown) => () => ({ mutateAsync });
  return { useApiClient: () => usage, useBudget: () => ({ data: b }), useCategories: () => ({ data: [{ id: "f", name: "Food", kind: "pocket" }] }), useTasks: () => ({ data: [] }), useTransactions: () => ({ data: [] }), useProfile: () => ({ data: { isDemo: true } }),
    useCreateTransaction: of(job.add), useDeleteTransaction: of(job.remove), useCreateTask: of(job.task), useDeleteTask: of(job.untask), useSetReceipt: of(job.receipt) };
});
const start = () => renderHook(() => useAssistant(), { wrapper: ({ children }: { children: ReactNode }) => <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{children}</QueryClientProvider> }).result;
const says = (v: object) => ({ data: { text: "Here it is.", proposals: [], used: 5, allowed: 5, ...v }, error: null });
const lunch = { kind: "expense", title: "Zomato lunch", amount: "250", category: "Food" };

beforeEach(() => { vi.resetAllMocks(); job.add.mockResolvedValue({ id: "tx" }); });

describe("useAssistant", () => {
  it("saves nothing until a card is confirmed, once, and can take it back", async () => {
    invoke.mockResolvedValue(says({ proposals: [lunch] }));
    const a = start();
    await act(() => a.current.send("Add 250 for lunch"));
    const card = a.current.messages[1].cards[0];
    expect(card.at).toBe("open");
    expect(job.add).not.toHaveBeenCalled();
    await act(async () => { await Promise.all([a.current.confirm(card), a.current.confirm(card)]); });
    expect(job.add).toHaveBeenCalledTimes(1);
    expect(job.add.mock.calls[0][0]).toMatchObject({ id: card.id, amount: 25000, categoryId: "f" });
    expect(a.current.messages[1].cards[0].at).toBe("saved");
    await act(() => a.current.undo(a.current.messages[1].cards[0]));
    expect(job.remove).toHaveBeenCalledWith(expect.objectContaining({ id: card.id }));
  });
  it("a save that fails can be tried again with the same id", async () => {
    invoke.mockResolvedValue(says({ proposals: [lunch] }));
    job.add.mockRejectedValueOnce(new Error("x"));
    const a = start();
    await act(() => a.current.send("Add"));
    await act(() => a.current.confirm(a.current.messages[1].cards[0]));
    expect(a.current.messages[1].cards[0]).toMatchObject({ at: "open", problem: expect.stringMatching(/^Not saved\./) });
    await act(() => a.current.confirm(a.current.messages[1].cards[0]));
    expect(job.add.mock.calls[0][0].id).toBe(job.add.mock.calls[1][0].id);
  });
  it("keeps the receipt that was read with the expense", async () => {
    invoke.mockResolvedValue(says({ text: "", proposals: [lunch] }));
    const a = start(), file = new File(["x"], "bill.png", { type: "image/png" });
    await act(() => a.current.scan({ name: "bill.png", type: "image/png", data: "eA==", file } as Scan));
    expect(invoke.mock.calls[0][1].body).toMatchObject({ action: "receipt", categories: ["Food"] });
    await act(() => a.current.confirm(a.current.messages[1].cards[0]));
    expect(job.receipt).toHaveBeenCalledWith({ tx: { id: "tx" }, file });
    expect(a.current.messages[1].cards[0].note).toBe("The receipt is attached.");
  });
  it("sends the conversation so far, and gives a question that failed back", async () => {
    invoke.mockResolvedValueOnce(says({}));
    const a = start();
    await act(() => a.current.send("One"));
    const refused = (status: number, body: object) => ({ data: null, error: Object.assign(new Error("x"), { context: new Response(JSON.stringify(body), { status }) }) });
    invoke.mockResolvedValueOnce(refused(502, { error: "unreachable", message: "The AI didn't answer." }));
    await act(() => a.current.send("Two"));
    expect(invoke.mock.calls[1][1].body.messages.map((m: { text: string }) => m.text)).toEqual(["One", "Here it is.", "Two"]);
    expect(a.current).toMatchObject({ problem: "The AI didn't answer.", failed: { text: "Two" }, limit: false });
    expect(a.current.messages).toHaveLength(2);
    invoke.mockResolvedValueOnce(refused(429, { error: "limit", message: "Last one" }));
    await act(() => a.current.send("Two"));
    await waitFor(() => expect(a.current.limit).toBe(true));
  });
});
