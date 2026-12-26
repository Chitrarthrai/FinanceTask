import { QueryClient } from "@tanstack/react-query";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { copyTime, followSession, keptDemo, showCopy } from "./lastCopy";

const settings = { monthlySalary: 3100000, fixed: [], variable: [], savings: { mode: "amount", value: 0 }, emergencyFund: 0 };
const budget = { today: "2026-12-21", timezone: "Asia/Kolkata", currency: "INR", settings, plan: [{ startsOn: "2000-01-01", settings, alreadySpent: 0 }], spends: [{ amount: 1000000, localDate: "2026-12-21", countsAgainstPocket: true }], remainingToday: 1 };
const row = { id: "t1", title: "Chai", localDate: "2026-12-21" };

let qc: QueryClient;
let auth: (event: string, session: { user: { id: string } } | null) => void;
let stop: () => void;
/** A page load: a new cache, the same browser storage. */
const load = () => {
  stop?.();
  qc = new QueryClient();
  stop = followSession({ auth: { onAuthStateChange: (f: typeof auth) => { auth = f; return { data: { subscription: { unsubscribe() {} } } }; } } } as never, qc);
};
const fetched = (key: unknown[], data: unknown) => qc.fetchQuery({ queryKey: key, queryFn: async () => data });
const everything = async () => {
  await fetched(["budget", "auto"], budget);
  await fetched(["transactions", "2026-12"], [row]);
  await fetched(["transactions", "2026-11"], [{ ...row, id: "old" }]);
  await fetched(["profile"], { email: "someone@example.com" });
  await fetched(["categories"], []);
  vi.advanceTimersByTime(1000);
};

beforeEach(() => { vi.useFakeTimers({ now: new Date("2026-12-21T16:11:00Z") }); load(); });
afterEach(() => { stop(); localStorage.clear(); vi.useRealTimers(); });

it("brings this month back after a reload, and nothing it shouldn't keep", async () => {
  auth("SIGNED_IN", { user: { id: "a" } });
  await everything();
  const kept = JSON.stringify(localStorage);
  expect(kept).not.toContain("someone@example.com");
  expect(kept).not.toContain("old");
  load();
  auth("INITIAL_SESSION", { user: { id: "a" } });
  vi.advanceTimersByTime(60_000);
  expect(copyTime()).toBe("9:41 PM");
  expect(showCopy(qc)).toBe(true);
  expect(qc.getQueryData(["transactions", "2026-12"])).toEqual([row]);
  // It keeps its real age, so the page can say that it is a copy.
  expect(qc.getQueryState(["transactions", "2026-12"])!.dataUpdatedAt).toBe(Date.parse("2026-12-21T16:11:00Z"));
});
it("works out today again when the copy is from an earlier day", async () => {
  auth("SIGNED_IN", { user: { id: "a" } });
  await everything();
  load();
  vi.setSystemTime(new Date("2026-12-22T06:00:00Z"));
  auth("INITIAL_SESSION", { user: { id: "a" } });
  expect(copyTime()).toBe("9:41 PM on 21 Dec");
  showCopy(qc);
  // 31,000 - 10,000 = 21,000 over the 10 days from the 22nd
  expect(qc.getQueryData(["budget", "auto"])).toMatchObject({ today: "2026-12-22", dailyAllowance: 210000, remainingToday: 210000 });
});
it("is gone in a new month, for another person, and after signing out", async () => {
  const start = async () => { localStorage.clear(); load(); vi.setSystemTime(new Date("2026-12-21T16:11:00Z")); auth("SIGNED_IN", { user: { id: "a" } }); await everything(); expect(copyTime()).not.toBeNull(); };
  await start();
  vi.setSystemTime(new Date("2027-01-01T06:00:00Z"));
  expect(copyTime()).toBeNull();
  auth("TOKEN_REFRESHED", { user: { id: "a" } });
  expect(JSON.stringify(localStorage)).not.toContain("Chai");
  await start();
  auth("SIGNED_IN", { user: { id: "b" } });
  expect(copyTime()).toBeNull();
  expect(JSON.stringify(localStorage)).not.toContain("Chai");
  await start();
  await fetched(["repeats"], []); // a save is waiting when the sign-out comes
  auth("SIGNED_OUT", null);
  vi.advanceTimersByTime(5000);
  expect(JSON.stringify(localStorage)).not.toContain("Chai");
});
it("a session that can't be checked offline doesn't throw the copy away", async () => {
  auth("SIGNED_IN", { user: { id: "a" } });
  await everything();
  load();
  vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
  localStorage.setItem("sb-x-auth-token", JSON.stringify({ user: { id: "a" } }));
  auth("INITIAL_SESSION", null);
  expect(copyTime()).toBe("9:41 PM");
  // Signed out elsewhere: the stored sign-in is gone, and so is the copy.
  localStorage.removeItem("sb-x-auth-token");
  auth("INITIAL_SESSION", null);
  expect(copyTime()).toBeNull();
  expect(JSON.stringify(localStorage)).not.toContain("Chai");
  vi.restoreAllMocks();
});
it("remembers that it is the demo, and never the name of a real account", async () => {
  auth("SIGNED_IN", { user: { id: "a" } });
  await fetched(["profile"], { email: "demo@x.in", fullName: "Aarav Shah", isDemo: true });
  await fetched(["budget", "auto"], budget);
  vi.advanceTimersByTime(1000);
  load();
  auth("INITIAL_SESSION", { user: { id: "a" } });
  expect(keptDemo()).toEqual({ name: "Aarav Shah" });
  // The next save, before the profile has loaded, doesn't forget it.
  await fetched(["budget", "auto"], budget);
  vi.advanceTimersByTime(1000);
  expect(keptDemo()).toEqual({ name: "Aarav Shah" });
  await fetched(["profile"], { email: "a@b.in", fullName: "Asha Rao", isDemo: false });
  vi.advanceTimersByTime(1000);
  expect(keptDemo()).toBeNull();
  expect(JSON.stringify(localStorage)).not.toContain("Asha");
});
