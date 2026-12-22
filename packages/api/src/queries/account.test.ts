import { describe, expect, it, vi } from "vitest";
import type { ApiClient } from "../client";
import { changePassword, exportRows, uploadReceipt } from "./account";
import { createMonthlyRule } from "./recurring";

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

it("a monthly rule starts the month after, so the saved one isn't posted twice", async () => {
  const insert = vi.fn(() => ({ select: async () => ({ data: [{ id: "r" }], error: null, status: 201 }) }));
  await createMonthlyRule({ from: () => ({ insert }) } as unknown as ApiClient, "u1",
    { type: "expense", amount: 2200000, title: "Rent", categoryId: null, occurredAt: "2026-01-31T06:30:00Z" }, "2026-01-31");
  expect(insert).toHaveBeenCalledWith(expect.objectContaining({ anchor_date: "2026-01-31", next_date: "2026-02-28", template: expect.objectContaining({ amount: 22000 }) }));
});
