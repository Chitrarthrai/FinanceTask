import { expect, it, vi } from "vitest";
import type { ApiClient } from "../client";
import { saveNote, sortNotes, type Note } from "./notes";

const note = (id: string, updatedAt: string, pinned = false): Note => ({ id, title: id, body: "", pinned, taskId: null, updatedAt });
it("puts pinned notes first, then the newest", () => {
  expect(sortNotes([note("a", "2026-12-01"), note("b", "2026-12-20"), note("c", "2026-11-01", true)]).map((n) => n.id)).toEqual(["c", "b", "a"]);
});
it("saves by the id it was given, and never touches whether it is deleted", async () => {
  const row = { id: "n1", title: "Goa", body: " x ", is_pinned: true, task_id: "t1", updated_at: "2026-12-21T00:00:00Z" };
  const upsert = vi.fn(() => ({ select: async () => ({ data: [row], error: null, status: 200 }) }));
  expect(await saveNote({ from: () => ({ upsert }) } as unknown as ApiClient, "u1", { id: "n1", title: " Goa ", body: " x ", pinned: true, taskId: "t1" })).toEqual({ id: "n1", title: "Goa", body: " x ", pinned: true, taskId: "t1", updatedAt: row.updated_at });
  expect(upsert).toHaveBeenCalledWith({ id: "n1", user_id: "u1", title: "Goa", body: " x ", is_pinned: true, task_id: "t1" });
});
