import { expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({ exportRows: vi.fn() }));
const csv = vi.hoisted(() => ({ files: {} as Record<string, string> }));
vi.mock("@financetask/api", () => api);
vi.mock("./csv", async (real) => ({ ...(await real<typeof import("./csv")>()), download: (name: string, text: string) => { csv.files[name] = text; } }));
const { exportFiles } = await import("./exporting");

it("names the category, uses local time, and leaves out empty files", async () => {
  api.exportRows.mockImplementation(async (_: unknown, t: string) => (t === "categories" ? [{ id: "c", name: "Food" }] : t === "transactions" ? [{ id: "t", user_id: "u", category_id: "c", occurred_at: "2026-12-21T20:00:00Z", deleted_at: null }] : []));
  expect(await exportFiles({} as never, ["transactions", "notes"], "Asia/Kolkata")).toEqual(["transactions"]);
  expect(csv.files).toEqual({ "financetask-transactions.csv": '"id","category","occurred_at"\r\n"t","Food","2026-12-22 01:30"' });
});
