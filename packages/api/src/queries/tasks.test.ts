import { expect, it, vi } from "vitest";
import type { ApiClient } from "../client";
import { createTask, markNotDone, statusOf, updateTask } from "./tasks";

const row = { id: "9b2f7a52-52a0-4a3b-8f0a-0d8c5d1d2e10", title: "Gym", status: "not_done", priority: "low", due_at: null, tags: [], repeat: "none" };
/** Records each request: table, verb, body and filters. */
function fake(answers: { data?: unknown; error?: { message: string; code: string } }[]) {
  const calls: Record<string, unknown>[] = [];
  const from = vi.fn((table: string) => {
    const call: Record<string, unknown> = { table };
    calls.push(call);
    const answer = { data: null, error: null, status: 200, ...answers[calls.length - 1] };
    const b: Record<string, unknown> = {};
    for (const verb of ["insert", "update", "upsert"]) b[verb] = (body: unknown, o?: unknown) => { Object.assign(call, { verb, body, o }); return b; };
    b.eq = (c: string, v: unknown) => { call[c] = v; return b; };
    b.select = () => b;
    b.then = (ok: (v: unknown) => unknown, no: (e: unknown) => unknown) => Promise.resolve(answer).then(ok, no);
    return b;
  });
  return { calls, client: { from, auth: { getSession: async () => ({ data: { session: { user: { id: "u1" } } }, error: null }) } } as unknown as ApiClient };
}
const input = { title: "  Buy milk ", status: "todo" as const, priority: "medium" as const, dueAt: null, remindMinutesBefore: null, repeat: "none" as const, categoryId: null, tags: [] };

it("adds a task once, also when the answer to the first try got lost", async () => {
  const { client, calls } = fake([{ error: { message: "duplicate", code: "23505" } }, { data: [{ ...row, title: "Buy milk" }] }]);
  const t = await createTask(client, "u1", row.id, input);
  expect(t.title).toBe("Buy milk");
  expect(calls[0]).toMatchObject({ table: "tasks", verb: "insert", body: { id: row.id, user_id: "u1", title: "Buy milk" } });
  expect(calls[1]).toMatchObject({ verb: "update", id: row.id });
});
it("changes only what was changed", async () => {
  const { client, calls } = fake([{ data: [row] }]);
  await updateTask(client, row.id, { dueAt: null, title: " Gym " });
  expect(calls[0].body).toEqual({ title: "Gym", due_at: null });
});
it("a blank title is refused before it is sent, and a missing row is an error", async () => {
  const { client, calls } = fake([{ data: [] }]);
  await expect(updateTask(client, row.id, { title: "  " })).rejects.toThrow();
  expect(calls).toHaveLength(0);
  await expect(updateTask(client, row.id, { priority: "high" })).rejects.toMatchObject({ code: "PGRST116" });
});
it("not done with a new date keeps the old one and adds one that follows it, once", async () => {
  const { client, calls } = fake([{ data: [row] }, {}]);
  const task = { id: row.id, title: "Gym", description: "Legs", status: "todo", priority: "low", dueAt: "2026-12-20T01:30:00Z", remindMinutesBefore: 60, repeat: "none", categoryId: null, tags: ["health"] } as never;
  await markNotDone(client, "u1", task, "No time", "2026-12-22T01:30:00Z");
  expect(calls[0]).toMatchObject({ verb: "update", id: row.id, body: { status: "not_done", not_done_reason: "No time" } });
  expect(calls[1]).toMatchObject({ verb: "upsert", body: { user_id: "u1", title: "Gym", description: "Legs", due_at: "2026-12-22T01:30:00Z", remind_minutes_before: 60, tags: ["health"], repeats_task_id: row.id }, o: { onConflict: "user_id,repeats_task_id", ignoreDuplicates: true } });
});
it("not done again: the copy from last time, edited or deleted since, comes back on the new day", async () => {
  const { client, calls } = fake([{ data: [row] }, { data: [] }, { data: [{ id: "copy" }] }]);
  await markNotDone(client, "u1", { id: row.id, title: "Gym", status: "todo", repeat: "none", tags: [] } as never, "No time", "2026-12-23T01:30:00Z");
  expect(calls[2]).toMatchObject({ verb: "update", repeats_task_id: row.id, body: { due_at: "2026-12-23T01:30:00Z", status: "todo", deleted_at: null } });
});
it("a new day that can't be saved puts the task back, or says what did happen", async () => {
  const task = { id: row.id, title: "Gym", status: "done", completedAt: "2026-12-19T05:00:00Z", notDoneReason: null, repeat: "none", tags: [] } as never;
  const down = { error: { message: "down", code: "500" } };
  const back = fake([{ data: [row] }, down, { data: [row] }]);
  await expect(markNotDone(back.client, "u1", task, "No time", "2026-12-22T01:30:00Z")).rejects.toThrow("down");
  expect(back.calls[2]).toMatchObject({ verb: "update", body: { status: "done", completed_at: "2026-12-19T05:00:00Z" } });
  const stuck = fake([{ data: [row] }, down, down]);
  await expect(markNotDone(stuck.client, "u1", task, "No time", "2026-12-22T01:30:00Z")).rejects.toMatchObject({ plain: true });
  expect(statusOf({ status: "todo", notDoneReason: null, completedAt: null })).toEqual({ status: "todo" });
});
it("without a new date, or when the task repeats by itself, nothing is added", async () => {
  const { client, calls } = fake([{ data: [row] }, { data: [row] }]);
  const task = { id: row.id, title: "Gym", repeat: "daily", tags: [] } as never;
  await markNotDone(client, "u1", task, "No time", "2026-12-22T01:30:00Z");
  await markNotDone(client, "u1", { ...(task as object), repeat: "none" } as never, "Blocked", null);
  expect(calls.map((c) => c.verb)).toEqual(["update", "update"]);
});
