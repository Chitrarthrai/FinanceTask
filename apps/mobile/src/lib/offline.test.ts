import type { ApiClient, BudgetData, Category, Transaction } from "@financetask/api";
import { budgetOn, planTimeline, type BudgetVersion } from "@financetask/core";
import { QueryClient } from "@tanstack/react-query";
import { mockFiles } from "./files.mock";
import { finishWaiting, isWaiting, noConnection, putAside, saveOrWait, send, startOffline, takeBack } from "./offline";
import { nameOf } from "./waiting";

jest.mock("expo-file-system", () => jest.requireActual("./files.mock"));
const mockServer = { rows: [] as string[], down: false, refuse: null as string | null };
const mockAnswer = async (id: string) => {
  if (mockServer.down) throw Object.assign(new Error("TypeError: Network request failed"), { status: 0 });
  if (mockServer.refuse === id) throw Object.assign(new Error("no such category"), { status: 409 });
  mockServer.rows.push(id);
};
jest.mock("@financetask/api", () => ({
  allowRenewal: () => undefined,
  createTransaction: (_c: unknown, i: { id: string }) => mockAnswer(i.id),
  createTask: (_c: unknown, _u: string, id: string) => mockAnswer(id),
  saveNote: (_c: unknown, _u: string, n: { id: string }) => mockAnswer(n.id),
  sortNotes: (n: unknown[]) => n,
  toSpendEntry: (t: { amount: number; localDate: string; type: string }) => ({ amount: t.amount, localDate: t.localDate, countsAgainstPocket: t.type === "expense" }),
}));

let tell: (event: string, session: { user: { id: string } } | null) => void = () => undefined;
const client = { auth: { onAuthStateChange: (f: typeof tell) => { tell = f; return { data: { subscription: { unsubscribe: () => undefined } } }; }, getSession: async () => ({}) } } as unknown as ApiClient;
const plan: BudgetVersion[] = [{ startsOn: "2000-01-01", alreadySpent: 0, settings: { monthlySalary: 3100000, fixed: [], variable: [], savings: { mode: "percent", value: 0 }, emergencyFund: 0 } }];
const budget = (today: string) => ({ ...budgetOn(plan, [], today), today, timezone: "Asia/Kolkata", currency: "INR", plan, spends: [], settings: plan[0].settings, timeline: planTimeline(plan, [], today) }) as unknown as BudgetData;
const row = (id: string) => ({ id, type: "expense", amount: 100, title: id, occurredAt: "2026-12-10T05:00:00Z", localDate: "2026-12-10" }) as Transaction;
const tea = { kind: "transaction" as const, id: "tea", source: "manual" as const, input: { type: "expense" as const, amount: 30000, title: "Tea", categoryId: null, occurredAt: "2026-12-15T06:00:00Z" } };

let qc: QueryClient, stop: () => void;
const start = () => { qc = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } }); stop = startOffline(client, qc); };
const load = (key: unknown[], data: unknown) => qc.fetchQuery({ queryKey: key, queryFn: async () => data, staleTime: 0 });
const left = () => qc.getQueryData<BudgetData>(["budget", "auto"])!.remainingToday;
const ids = () => qc.getQueryData<Transaction[]>(["transactions", "2026-12"])!.map((t) => t.id);

beforeEach(async () => {
  jest.useFakeTimers({ now: new Date("2026-12-15T08:00:00Z") });
  mockFiles.clear();
  Object.assign(mockServer, { rows: [], down: false, refuse: null });
  start();
  tell("INITIAL_SESSION", { user: { id: "me" } });
  await jest.advanceTimersByTimeAsync(1);
  await load(["categories"], [] as Category[]);
  await load(["budget", "auto"], budget("2026-12-15"));
  await load(["transactions", "2026-12"], [row("old")]);
});
afterEach(() => { stop(); jest.useRealTimers(); });

describe("adding without a connection", () => {
  it("counts at once, survives a restart, and is sent once", async () => {
    const before = left();
    mockServer.down = true;
    expect(await saveOrWait(tea, () => mockAnswer("tea"))).toBe("waiting");
    expect(ids()).toEqual(["tea", "old"]);
    expect(left()).toBe(before - 30000);

    await jest.advanceTimersByTimeAsync(1100); // the copy is written
    stop(); start(); // the app is closed and opened again, still offline
    expect(ids()).toEqual(["tea", "old"]);
    expect(left()).toBe(before - 30000);
    tell("INITIAL_SESSION", null); // a sign-in that can't be renewed
    expect(isWaiting("tea")).toBe(true);

    mockServer.down = false;
    tell("TOKEN_REFRESHED", { user: { id: "me" } });
    await jest.advanceTimersByTimeAsync(10);
    expect(mockServer.rows).toEqual(["tea"]);
    expect(isWaiting("tea")).toBe(false);
    await send();
    expect(mockServer.rows).toEqual(["tea"]);
  });
  it("doesn't count it twice when the server has it and only the answer got lost", async () => {
    putAside(tea);
    await load(["transactions", "2026-12"], [{ ...row("tea"), localDate: "2026-12-15" }, row("old")]);
    await load(["budget", "auto"], budget("2026-12-15")); // the server's sum, with it in there
    expect(ids()).toEqual(["tea", "old"]);
    expect(left()).toBe(budget("2026-12-15").remainingToday);
  });
  it("tells a lost connection from a refusal", async () => {
    await expect(saveOrWait(tea, async () => { throw Object.assign(new Error("bad"), { status: 400 }); })).rejects.toThrow("bad");
    expect(isWaiting("tea")).toBe(false);
    expect(noConnection(Object.assign(new Error("AbortError: Aborted"), { status: 0 }))).toBe(true);
    expect(noConnection(new Error("Not signed in"))).toBe(false); // signed in here, so this is a real answer
  });
});

describe("what waits", () => {
  it("one the server refuses stays with its reason, and the rest goes through", async () => {
    mockServer.refuse = "tea";
    putAside(tea);
    putAside({ kind: "note", id: "n", input: { id: "n", title: "", body: "Milk\nEggs", pinned: false, taskId: null } });
    await send();
    expect(mockServer.rows).toEqual(["n"]);
    expect(JSON.parse(mockFiles.get("doc/waiting-me.json")!)[0]).toMatchObject({ id: "tea", error: expect.any(String) });
    putAside({ ...tea, input: { ...tea.input, title: "Green tea" } }); // changing it clears the reason
    expect(JSON.parse(mockFiles.get("doc/waiting-me.json")!)[0].error).toBeUndefined();
  });
  it("can be taken back, and then it no longer counts", () => {
    const before = left();
    putAside(tea);
    expect(left()).toBe(before - 30000);
    expect(nameOf(takeBack("tea")!)).toBe("Tea");
    expect(left()).toBe(before);
    expect(mockFiles.has("doc/waiting-me.json")).toBe(false);
  });
  it("a task can be finished before it was ever sent", async () => {
    await load(["tasks", "open", 3], []);
    putAside({ kind: "task", id: "k", input: { title: "Call", status: "todo", priority: "low", dueAt: null, remindMinutesBefore: null, repeat: "none", categoryId: null, tags: [] } });
    expect(qc.getQueryData<unknown[]>(["tasks", "open", 3])).toHaveLength(1);
    finishWaiting("k", "done");
    expect(qc.getQueryData<unknown[]>(["tasks", "open", 3])).toHaveLength(0);
  });
});

describe("whose it is", () => {
  it("signing out drops the copy, keeps what waits, and the next person sees neither", async () => {
    putAside(tea);
    await jest.advanceTimersByTimeAsync(1100);
    expect(mockFiles.has("doc/last-copy.json")).toBe(true);
    tell("SIGNED_OUT", null);
    expect(mockFiles.has("doc/last-copy.json")).toBe(false);
    tell("SIGNED_IN", { user: { id: "other" } });
    await jest.advanceTimersByTimeAsync(10);
    expect(isWaiting("tea")).toBe(false);
    expect(mockServer.rows).toEqual([]);
    tell("SIGNED_OUT", null);
    tell("SIGNED_IN", { user: { id: "me" } });
    await jest.advanceTimersByTimeAsync(10);
    expect(mockServer.rows).toEqual(["tea"]);
  });
  it("the next day, and the next month, show that day's amount from an old copy", async () => {
    await jest.advanceTimersByTimeAsync(1100);
    stop();
    for (const [now, day] of [["2026-12-16T08:00:00Z", "2026-12-16"], ["2027-01-02T08:00:00Z", "2027-01-02"]]) {
      jest.setSystemTime(new Date(now));
      start();
      expect(qc.getQueryData<BudgetData>(["budget", "auto"])).toMatchObject({ today: day, remainingToday: budget(day).remainingToday });
      stop();
    }
  });
});
