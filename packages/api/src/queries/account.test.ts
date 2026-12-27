import { describe, expect, it, vi } from "vitest";
import type { ApiClient } from "../client";
import { changePassword, exportRows, signOutEverywhere } from "./account";
import { updatePassword } from "../session";
import { saveBudgetSettings } from "./budget";
import { replaceReceipt, uploadReceipt } from "./receipts";
import { startRepeat } from "./recurring";

describe("changePassword", () => {
  const client = (wrong: boolean) => {
    const updateUser = vi.fn(async () => ({ error: null }));
    const auth = {
      getUser: async () => ({ data: { user: { email: "a@b.co" } }, error: null }),
      signInWithPassword: async () => ({ error: wrong ? { message: "x", code: "invalid_credentials", status: 400 } : null }),
      updateUser,
    };
    return { api: { auth } as unknown as ApiClient, updateUser };
  };
  it("changes nothing when the current password is wrong", async () => {
    const c = client(true);
    await expect(changePassword(c.api, "bad", "newpass12")).rejects.toThrow("The current password is wrong");
    expect(c.updateUser).not.toHaveBeenCalled();
  });
  it("changes it when the current password is right", async () => {
    const c = client(false);
    await changePassword(c.api, "ok", "newpass12");
    expect(c.updateUser).toHaveBeenCalledWith({ password: "newpass12" });
  });
});

describe("browsers that get messages while closed", () => {
  const setup = (refused = false) => {
    const did: string[] = [];
    const b = { delete: () => b, eq: (c: string, v: string) => { did.push(`forget ${c}=${v}`); return b; }, select: async () => (refused ? { data: null, error: { message: "down", code: "500" }, status: 500 } : { data: [], error: null, status: 200 }) };
    const auth = {
      getSession: async () => ({ data: { session: { user: { id: "u1" } } } }), getUser: async () => ({ data: { user: { email: "a@b.co" } }, error: null }),
      signInWithPassword: async () => ({ error: null }), updateUser: async () => { did.push("password"); return { error: null }; },
      signOut: async (o: { scope: string }) => { did.push(`out ${o.scope}`); return { error: null }; },
    };
    return { did, api: { auth, from: () => b } as unknown as ApiClient };
  };
  it("are forgotten before signing out everywhere, and after a new password", async () => {
    const out = setup(), pass = setup();
    await signOutEverywhere(out.api);
    expect(out.did).toEqual(["forget user_id=u1", "out global"]);
    await changePassword(pass.api, "ok", "newpass12");
    expect(pass.did).toEqual(["password", "forget user_id=u1"]);
    const reset = setup();
    await updatePassword(reset.api, "newpass12");
    expect(reset.did).toEqual(["password", "forget user_id=u1"]);
  });
  it("a changed password counts as changed when they can't be forgotten", async () => {
    await expect(changePassword(setup(true).api, "ok", "newpass12")).resolves.toBeUndefined();
  });
});

it("exportRows keeps reading past the server's page limit", async () => {
  const range = vi.fn(async (from: number, to: number) => ({
    data: Array.from({ length: Math.min(to + 1, 1500) - from }, (_, i) => ({ id: from + i })), error: null, status: 200,
  }));
  const q: Record<string, unknown> = { range };
  for (const m of ["select", "is", "order"]) q[m] = () => q;
  const rows = await exportRows({ from: () => q } as unknown as ApiClient, "transactions");
  expect(rows).toHaveLength(1500);
  expect(range).toHaveBeenCalledTimes(2);
});

it("uploadReceipt refuses the wrong type and size, and stores in the user's folder", async () => {
  const upload = vi.fn(async () => ({ error: null }));
  const client = { storage: { from: () => ({ upload }) } } as unknown as ApiClient;
  await expect(uploadReceipt(client, "u1", new File(["x"], "a.exe", { type: "application/x-msdownload" }))).rejects.toThrow(/Use a photo/);
  await expect(uploadReceipt(client, "u1", new File([new Uint8Array(5 * 1024 * 1024 + 1)], "a.png", { type: "image/png" }))).rejects.toThrow(/5 MB/);
  expect(await uploadReceipt(client, "u1", new File(["x"], "a.png", { type: "image/png" }))).toMatch(/^u1\/[\w-]+\.png$/);
});

describe("replaceReceipt", () => {
  const png = new File(["x"], "a.png", { type: "image/png" });
  const setup = (rowError = false, removeError = false) => {
    const remove = vi.fn<(paths: string[]) => Promise<object>>(async () => ({ error: removeError ? { message: "x" } : null }));
    const update = vi.fn<(patch: object) => object>(() => ({ eq: () => ({ select: async () => (rowError ? { data: null, error: { message: "offline", code: "x" }, status: 500 } : { data: [{ id: "t" }], error: null, status: 200 }) }) }));
    const client = { storage: { from: () => ({ upload: async () => ({ error: null }), remove }) }, from: () => ({ update }) } as unknown as ApiClient;
    return { client, remove, update };
  };
  const tx = { id: "t", receiptPath: "u1/old.png" };

  it("deletes the old file only after the row points at the new one", async () => {
    const f = setup();
    expect(await replaceReceipt(f.client, "u1", tx, png)).toBe(true);
    expect(f.update).toHaveBeenCalledWith({ receipt_path: expect.stringMatching(/^u1\//) });
    expect(f.remove.mock.calls).toEqual([[["u1/old.png"]]]);
  });
  it("keeps the old receipt and cleans up the new file when the row can't be saved, or on cancel", async () => {
    const failed = setup(true);
    await expect(replaceReceipt(failed.client, "u1", tx, png)).rejects.toThrow("offline");
    const cancelled = setup();
    await expect(replaceReceipt(cancelled.client, "u1", tx, png, AbortSignal.abort())).rejects.toThrow("Cancelled");
    expect(cancelled.update).not.toHaveBeenCalled();
    for (const f of [failed, cancelled]) expect(f.remove.mock.calls.flat(2)).not.toContain("u1/old.png");
  });
  it("removes, and says when the file itself was left behind", async () => {
    const f = setup(false, true);
    expect(await replaceReceipt(f.client, "u1", tx, null)).toBe(false);
    expect(f.update).toHaveBeenCalledWith({ receipt_path: null });
  });
});

it("saving a budget keeps due days, yearly costs and the salary day", async () => {
  const upsert = vi.fn<(row: object) => object>(() => ({ select: async () => ({ data: [{ user_id: "u1" }], error: null, status: 200 }) }));
  await saveBudgetSettings({ from: () => ({ upsert }) } as unknown as ApiClient, "u1", {
    monthlySalary: 100, variable: [], savings: { mode: "percent", value: 0 }, emergencyFund: 0, salaryDay: 5,
    fixed: [{ name: "Rent", amount: 2200000, dueDay: 1 }, { name: "Insurance", amount: 20000, yearly: 240000, dueDay: 23, dueMonth: 12 }],
  });
  expect(upsert).toHaveBeenCalledWith(expect.objectContaining({
    salary_day: 5, fixed_items: [{ name: "Rent", amount: 22000, due_day: 1 }, { name: "Insurance", amount: 200, yearly: 2400, due_day: 23, due_month: 12 }],
  }));
});

describe("startRepeat", () => {
  const input = { type: "expense" as const, amount: 2200000, title: "Rent", categoryId: null, occurredAt: "2026-01-31T06:30:00Z" };
  const setup = () => {
    const done = { select: async () => ({ data: [{ id: "t" }], error: null, status: 200 }) };
    const upsert = vi.fn<(row: object) => object>(() => done), update = vi.fn<(patch: object) => object>(() => ({ eq: () => done }));
    return { client: { from: () => ({ upsert, update }) } as unknown as ApiClient, upsert, update };
  };
  it("starts the month after, and uses the transaction's id so a retry can't make a second rule", async () => {
    const f = setup();
    await startRepeat(f.client, "u1", { id: "t", recurringRuleId: null }, input, "2026-01-31", "2026-01-31", "monthly");
    expect(f.upsert).toHaveBeenCalledWith(expect.objectContaining({ id: "t", anchor_date: "2026-01-31", next_date: "2026-02-28", active: true, template: expect.objectContaining({ amount: 22000 }) }));
    expect(f.update).toHaveBeenCalledWith({ recurring_rule_id: "t" });
  });
  it("repeats once a year", async () => {
    const f = setup();
    await startRepeat(f.client, "u1", { id: "t", recurringRuleId: "r" }, input, "2026-01-31", "2026-04-10", "yearly");
    expect(f.upsert).toHaveBeenCalledWith(expect.objectContaining({ frequency: "yearly", next_date: "2027-01-31" }));
  });
  it("never back-fills months that have already passed", async () => {
    const f = setup();
    await startRepeat(f.client, "u1", { id: "t", recurringRuleId: "r" }, input, "2026-01-31", "2026-04-10", "monthly");
    expect(f.upsert).toHaveBeenCalledWith(expect.objectContaining({ id: "r", next_date: "2026-04-30" }));
    expect(f.update).not.toHaveBeenCalled();
  });
});
