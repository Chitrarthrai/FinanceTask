import { describe, expect, it, vi } from "vitest";
import type { ApiClient } from "../client";
import { deleteAccount, saveAvatar, saveProfile } from "./account";

function fake({ rpcError, rows = [{ id: "u" }] }: { rpcError?: string; rows?: unknown[] } = {}) {
  const log: string[] = [];
  const update = vi.fn(() => ({ eq: () => ({ select: async () => { log.push("row"); return { data: rows, error: null, status: 200 }; } }) }));
  const storage = { from: (b: string) => ({
    list: async () => { log.push(`list ${b}`); return { data: b === "receipts" ? [{ name: "a.png" }] : [], error: null }; },
    remove: async (p: string[]) => { log.push(`remove ${b} ${p.join()}`); return { error: null }; },
    upload: async () => { log.push("upload"); return { error: null }; },
  }) };
  const client = { storage, from: () => ({ update }), auth: { getUser: async () => ({ data: { user: { id: "u", email: "a@b.in" } }, error: null }),
    signInWithPassword: async ({ password }: { password: string }) => ({ error: password === "right" ? null : { message: "no", code: "invalid_credentials", status: 400 } }) },
    rpc: async (n: string) => { log.push(n); return { error: rpcError ? { message: rpcError } : null, status: rpcError ? 500 : 204 }; } } as unknown as ApiClient;
  return { client, log, update };
}

it("saveProfile sends only what changed", async () => {
  const f = fake();
  await saveProfile(f.client, "u", { weekStart: 0 });
  expect(f.update).toHaveBeenCalledWith({ week_start: 0 });
});
describe("saveAvatar", () => {
  it("removes the old photo last", async () => {
    const f = fake();
    await saveAvatar(f.client, "u", "u/old.jpg", new Blob(["x"]));
    expect(f.log).toEqual(["upload", "row", "remove avatars u/old.jpg"]);
  });
  it("takes the new photo away again when the profile can't be saved", async () => {
    const f = fake({ rows: [] });
    await expect(saveAvatar(f.client, "u", "u/old.jpg", new Blob(["x"]))).rejects.toThrow("Profile not found");
    expect(f.log.at(-1)).toMatch(/^remove avatars u\/(?!old)/);
  });
});
describe("deleteAccount", () => {
  it("removes the pictures only once the account is gone", async () => {
    const f = fake();
    expect(await deleteAccount(f.client, "right")).toBe(true);
    expect(f.log.slice(2)).toEqual(["delete_own_account", "remove receipts u/a.png"]);
  });
  it("a wrong password stops it before anything happens", async () => {
    const f = fake();
    await expect(deleteAccount(f.client, "guess")).rejects.toMatchObject({ code: "invalid_credentials" });
    expect(f.log).toEqual([]);
  });
  it("says so when it stopped before the account was touched", async () => {
    const f = fake();
    (f.client.storage as unknown as { from: () => object }).from = () => ({ list: async () => ({ data: null, error: { message: "offline" } }) });
    await expect(deleteAccount(f.client, "right")).rejects.toMatchObject({ code: "not_started" });
    expect(f.log).toEqual([]);
  });
  it("touches nothing when the account can't be deleted", async () => {
    const f = fake({ rpcError: "no" });
    await expect(deleteAccount(f.client, "right")).rejects.toThrow("no");
    expect(f.log.some((l) => l.startsWith("remove"))).toBe(false);
  });
});
