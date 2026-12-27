import type { PGlite } from "@electric-sql/pglite";
import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { reminderAt } from "../../packages/core/src/reminders";
import { handle, type Deps, type Push } from "../functions/push/handler";
import { asUser, createAuthUser, createTestDb } from "./harness";

const push = (over: Partial<Push> = {}): Push => ({ user_id: "u", key: "k", kind: "task", title: "Pay rent", body: "Due today", token: "https://fcm.googleapis.com/a", p256dh: "p", auth: "a", ...over });
const waiting: (() => Promise<void>)[] = [];
function setup(list: Push[], status: (p: Push) => number | Error = () => 201) {
  const deps = {
    isUser: vi.fn(async (t: string) => t === "demo"), later: vi.fn((work: () => Promise<void>) => { waiting.push(work); }),
    isKey: vi.fn(async (k: string) => k === "good"), claim: vi.fn(async () => list), forget: vi.fn(async () => {}), giveBack: vi.fn(async () => {}),
    send: vi.fn<Deps["send"]>(async (p) => { const s = status(push(p)); if (s instanceof Error) throw s; return s; }),
  };
  return { deps, call: (key?: string) => handle(new Request("http://x/push", { method: "POST", headers: key ? { "x-push-key": key } : {} }), deps) };
}

describe("the push function", () => {
  it("does nothing for anyone but the schedule", async () => {
    const { deps, call } = setup([push()]);
    expect((await call()).status).toBe(401);
    expect((await call("bad")).status).toBe(401);
    expect(deps.claim).not.toHaveBeenCalled();
  });
  it("sends the title, and where a tap leads", async () => {
    const { deps, call } = setup([push(), push({ key: "n", kind: "limit" })]);
    expect(await (await call("good")).json()).toEqual({ sent: 2, failed: 0 });
    expect(deps.send.mock.calls.map((c) => JSON.parse(c[1]))).toEqual([{ title: "Pay rent", body: "Due today", tag: "k", to: "/tasks" }, { title: "Pay rent", body: "Due today", tag: "n", to: "/categories" }]);
  });
  it("sends a test with fixed words, only to a signed-in person's own browser", async () => {
    const { deps } = setup([]);
    const ask = (token: string, browser: unknown) => handle(new Request("http://x/push", { method: "POST", headers: { authorization: `Bearer ${token}` }, body: JSON.stringify({ browser, title: "Buy now" }) }), deps);
    const mine = { endpoint: "https://fcm.googleapis.com/fcm/send/x", keys: { p256dh: "p", auth: "a" } };
    expect((await ask("nobody", mine)).status).toBe(401);
    for (const endpoint of ["http://169.254.169.254/", "https://evil.com/", "https://fcm.googleapis.com.evil.com/x", "https://fcm.googleapis.com@evil.com/"]) expect((await ask("demo", { ...mine, endpoint })).status, endpoint).toBe(400);
    expect((await ask("demo", null)).status).toBe(400);
    expect(waiting).toHaveLength(0);
    expect((await ask("demo", mine)).status).toBe(202);
    expect(deps.send).not.toHaveBeenCalled();
    await waiting.pop()!();
    expect(deps.send).toHaveBeenCalledTimes(1);
    expect(deps.send.mock.calls[0][0].token).toBe(mine.endpoint);
    expect(deps.send.mock.calls[0][1]).not.toContain("Buy now");
    expect(deps.claim).not.toHaveBeenCalled();
  });
  it("forgets a browser that is gone, and tries again only when nobody was reached", async () => {
    const gone = setup([push()], () => 410);
    await gone.call("good");
    expect(gone.deps.forget).toHaveBeenCalledWith("https://fcm.googleapis.com/a");
    expect(gone.deps.giveBack).not.toHaveBeenCalled();
    const down = setup([push(), push({ token: "b" })], () => new Error("no answer"));
    await down.call("good");
    expect(down.deps.giveBack.mock.calls).toEqual([["u", "k"]]);
    const half = setup([push(), push({ token: "b" })], (p) => (p.token === "b" ? 201 : 503));
    await half.call("good");
    expect(half.deps.giveBack).not.toHaveBeenCalled();
  });
});

describe("claim_pushes", () => {
  let db: PGlite;
  const A = randomUUID(), zone = "Asia/Kolkata", NOW = "2026-12-21T12:00:30Z"; // 17:30 in India
  const device = (token = "https://fcm.googleapis.com/fcm/send/a") => asUser(db, A, (tx) => tx.query("insert into public.push_tokens (token, user_id, platform, p256dh, auth) values ($1, $2, 'web', 'p', 'a')", [token, A]));
  const task = async (due: string, before: number | null, over: { status?: string; priority?: string } = {}) => {
    const id = randomUUID();
    await db.query("insert into public.tasks (id, user_id, title, due_at, remind_minutes_before, status, priority) values ($1, $2, 'Pay rent', $3, $4, $5, $6)", [id, A, due, before, over.status ?? "todo", over.priority ?? "medium"]);
    return id;
  };
  const claim = async (now = NOW) => (await db.query<Push>("select * from public.claim_pushes($1)", [now])).rows;
  beforeEach(async () => { db = await createTestDb(); await createAuthUser(db, { id: A, email: "a@x.y" }); });

  it("finds what the apps would remind of, with the same key, once", async () => {
    await device();
    const cases: [string, number][] = [
      ["2026-12-21T12:00:00Z", 0], ["2026-12-21T12:10:00Z", 10], ["2026-12-21T13:00:00Z", 60], ["2026-12-22T12:00:00Z", 1440],
    ];
    const want: string[] = [];
    for (const [due, before] of cases) want.push(`${await task(due, before)}@${reminderAt({ dueAt: due, remindMinutesBefore: before }, zone)}`);
    await task("2026-12-21T12:30:00Z", 10); // not yet
    await task("2026-12-21T10:30:00Z", 0); // long ago
    await task("2026-12-21T12:00:00Z", null);
    await task("2026-12-21T12:00:00Z", 0, { status: "done" });
    const got = await claim();
    expect(got.map((p) => p.key).sort()).toEqual(want.sort());
    expect(got.find((p) => p.key.startsWith(want[0].slice(0, 36)))).toMatchObject({ kind: "task", title: "Pay rent" });
    expect(new Set(got.map((p) => p.body))).toEqual(new Set(["Due at 5:30 PM", "Due at 5:40 PM", "Due at 6:30 PM", "Due Tue 22 Dec · 5:30 PM"]));
    expect(await claim()).toEqual([]);
  });
  it("reminds at 9 in the morning of a task without a time, that day or the day before", async () => {
    await device();
    const due = "2026-12-22T18:29:00Z"; // 23:59 on the 22nd
    const today = await task(due, 0), before = await task(due, 1440);
    const first = await claim("2026-12-21T03:30:10Z"), then = await claim("2026-12-22T03:30:10Z");
    expect(first.map((p) => [p.key, p.body])).toEqual([[`${before}@${reminderAt({ dueAt: due, remindMinutesBefore: 1440 }, zone)}`, "Due Tue 22 Dec"]]);
    expect(then.map((p) => [p.key, p.body])).toEqual([[`${today}@${reminderAt({ dueAt: due, remindMinutesBefore: 0 }, zone)}`, "Due today"]]);
  });
  it("keeps quiet hours, over midnight too, but lets urgent tasks through when asked", async () => {
    await device();
    await db.query("update public.profiles set quiet_hours = '{\"from\":\"17:00\",\"until\":\"07:00\",\"urgent\":true}' where id = $1", [A]);
    await task("2026-12-21T12:00:00Z", 0);
    const urgent = await task("2026-12-21T12:00:00Z", 0, { priority: "urgent" });
    expect((await claim()).map((p) => p.key.slice(0, 36))).toEqual([urgent]);
  });
  it("sends a limit alert to every browser of that person", async () => {
    await device(); await device("https://web.push.apple.com/b");
    await db.query("insert into public.notifications (user_id, kind, dedupe_key, payload, created_at) values ($1, 'category_limit', 'k', '{\"name\":\"Food\",\"level\":80,\"spent\":80,\"limit\":100}', $2)", [A, NOW]);
    const got = await claim();
    expect(got.map((p) => [p.kind, p.title])).toEqual([["limit", "Food passed 80% of its limit"], ["limit", "Food passed 80% of its limit"]]);
  });
  it("goes on for everyone when one person's settings make no sense", async () => {
    await device();
    await task("2026-12-21T12:00:00Z", 0);
    for (const odd of ['{"from":"x","until":"25:99","urgent":"maybe"}', '"x"', "[1]", '{"from":{"a":1}}']) {
      await asUser(db, A, (tx) => tx.query("update public.profiles set quiet_hours = $1 where id = $2", [odd, A]));
      await db.query("delete from public.push_sent");
      expect(await claim(), odd).toHaveLength(1);
    }
    await expect(asUser(db, A, (tx) => tx.query("update public.profiles set timezone = 'Nowhere/City' where id = $1", [A]))).rejects.toThrow();
  });
  it("sends at most 10 a minute to 5 browsers of one person, and the rest after that", async () => {
    for (let i = 0; i < 8; i++) await device(`https://fcm.googleapis.com/${i}`);
    for (let i = 0; i < 13; i++) await task("2026-12-21T12:00:00Z", 0);
    const first = await claim(), second = await claim("2026-12-21T12:01:30Z");
    expect([first.length, second.length, (await claim("2026-12-21T12:02:30Z")).length]).toEqual([50, 15, 0]);
    expect(new Set([...first, ...second].map((p) => p.key)).size).toBe(13);
  });
  it("accepts only real push services, and nothing from the demo account", async () => {
    for (const bad of ["https://example.com/x", "http://fcm.googleapis.com/x", "https://fcm.googleapis.com.evil.com/x", "https://evilnotify.windows.com/x", "https://fcm.googleapis.com@evil.com/"]) await expect(device(bad), bad).rejects.toThrow(/push_tokens_web_check/);
    await device("https://updates.push.services.mozilla.com/wpush/v2/x");
    await db.query("update public.profiles set is_demo = true where id = $1", [A]);
    await expect(device()).rejects.toThrow(/row-level security/);
    await task("2026-12-21T12:00:00Z", 0);
    expect(await claim()).toEqual([]);
  });
});
