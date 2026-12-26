import { expect, it, vi } from "vitest";
import type { ApiClient } from "../client";
import { fetchMonthNote, listYear, saveMonthNote } from "./reports";

function fake(pages: unknown[][]) {
  const calls: [string, ...unknown[]][] = [];
  let n = 0;
  const from = vi.fn(() => {
    const b: Record<string, unknown> = { then: (ok: (v: unknown) => unknown) => Promise.resolve({ data: pages[n++], error: null, status: 200 }).then(ok) };
    for (const m of ["select", "gte", "lte", "is", "order", "range", "eq", "upsert"]) b[m] = (...a: unknown[]) => { calls.push([m, ...a]); return b; };
    return b;
  });
  return { calls, client: { from } as unknown as ApiClient };
}
const row = { id: "t", amount: 10, type: "expense", local_date: "2026-01-01" };

it("reads a long year in parts, so nothing is cut off at 1000 rows", async () => {
  const { client, calls } = fake([Array(1000).fill(row), [row]]);
  expect(await listYear(client, "2026")).toHaveLength(1001);
  expect(calls.filter((c) => c[0] === "range")).toEqual([["range", 0, 999], ["range", 1000, 1999]]);
});
it("a month's note is kept on its first day", async () => {
  const { client, calls } = fake([[], [{ month: "2026-12-01" }]]);
  expect(await fetchMonthNote(client, "2026-12")).toBe("");
  await saveMonthNote(client, "u1", "2026-12", " Goa in January \n");
  expect(calls).toContainEqual(["upsert", { user_id: "u1", month: "2026-12-01", body: "Goa in January" }, { onConflict: "user_id,month" }]);
});
