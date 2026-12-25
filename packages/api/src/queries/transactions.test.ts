import { describe, expect, it } from "vitest";
import { ZodError } from "zod";
import { ApiError } from "../errors";
import { makeFakeClient } from "../fakeClient";
import { createTransaction, listTransactions, restoreTransaction, searchFilter, softDeleteTransaction, updateTransaction } from "./transactions";

const input = {
  type: "expense" as const,
  amount: 12345,
  title: "Chai",
  categoryId: null,
  occurredAt: "2026-12-05T10:00:00+05:30",
};

describe("searchFilter", () => {
  it("looks in titles and notes, and in amounts when the text is one", () => {
    expect(searchFilter("chai")).toBe('title.imatch."chai",notes.imatch."chai"');
    expect(searchFilter("₹1,250.50")).toBe('title.imatch."₹1,250\\\\.50",notes.imatch."₹1,250\\\\.50",amount.eq.1250.5');
  });
  it("treats every special sign as plain text", () => {
    // The pattern's own escapes first, then the quotes around the value
    expect(searchFilter('5*%_a"b,c)')).toBe('title.imatch."5\\\\*%_a\\"b,c\\\\)",notes.imatch."5\\\\*%_a\\"b,c\\\\)"');
  });
});

describe("transactions queries", () => {
  it("rejects amount 0 with a zod error before any client call", async () => {
    const f = makeFakeClient();
    await expect(createTransaction(f.client, { ...input, amount: 0 })).rejects.toBeInstanceOf(ZodError);
    expect(f.insert).not.toHaveBeenCalled();
    expect(f.raw.from).not.toHaveBeenCalled();
  });

  it("sends rupees and the signed-in user id, never local_date", async () => {
    const f = makeFakeClient();
    const tx = await createTransaction(f.client, input);
    const sent = f.insert.mock.calls[0]?.[0] as Record<string, unknown>;
    expect(sent.user_id).toBe("user-1");
    expect(sent.amount).toBe(123.45);
    expect(sent).not.toHaveProperty("local_date");
    expect(tx.amount).toBe(12345);
  });

  it("throws ApiError when signed out", async () => {
    const f = makeFakeClient({ userId: null });
    await expect(createTransaction(f.client, input)).rejects.toBeInstanceOf(ApiError);
    expect(f.insert).not.toHaveBeenCalled();
  });

  it("trying again after a lost reply updates the saved row instead of adding a second", async () => {
    const id = "11111111-1111-4111-8111-111111111111";
    const f = makeFakeClient();
    await createTransaction(f.client, { ...input, id });
    const again = await createTransaction(f.client, { ...input, id, title: "Chai, two cups" });
    expect(f.rows).toHaveLength(1);
    expect(again).toMatchObject({ id, title: "Chai, two cups" });
  });

  it("surfaces a server rejection as ApiError", async () => {
    const f = makeFakeClient({ insertError: { message: "violates row-level security", code: "42501" } });
    await expect(createTransaction(f.client, input)).rejects.toMatchObject({ name: "ApiError", code: "42501" });
  });

  it("soft delete hides the row; restore brings it back exactly", async () => {
    const f = makeFakeClient();
    const tx = await createTransaction(f.client, input);
    const before = await listTransactions(f.client, "2026-12");
    expect(before).toHaveLength(1);

    await softDeleteTransaction(f.client, tx.id);
    expect(await listTransactions(f.client, "2026-12")).toHaveLength(0);
    expect(f.rows[0]?.deleted_at).not.toBeNull();

    await restoreTransaction(f.client, tx.id);
    expect(f.rows[0]?.deleted_at).toBeNull();
    expect(await listTransactions(f.client, "2026-12")).toEqual(before);
  });

  it("lists only the requested month, newest first", async () => {
    const f = makeFakeClient();
    await createTransaction(f.client, { ...input, occurredAt: "2026-12-01T10:00:00+05:30" });
    await createTransaction(f.client, { ...input, occurredAt: "2026-12-09T10:00:00+05:30" });
    await createTransaction(f.client, { ...input, occurredAt: "2026-11-30T10:00:00+05:30" });
    const list = await listTransactions(f.client, "2026-12");
    expect(list.map((t) => t.localDate)).toEqual(["2026-12-09", "2026-12-01"]);
  });

  it("restore of an unknown id throws", async () => {
    const f = makeFakeClient();
    await expect(restoreTransaction(f.client, "nope")).rejects.toBeInstanceOf(ApiError);
  });

  it("updates the editable fields and keeps the receipt", async () => {
    const f = makeFakeClient();
    const tx = await createTransaction(f.client, { ...input, receiptPath: "u/r.jpg" });
    const after = await updateTransaction(f.client, tx.id, { ...input, amount: 5000, title: "Coffee" });
    expect(after).toMatchObject({ id: tx.id, amount: 5000, title: "Coffee", receiptPath: "u/r.jpg" });
  });

  it("update of an unknown id throws instead of reporting success", async () => {
    const f = makeFakeClient();
    await expect(updateTransaction(f.client, "nope", input)).rejects.toMatchObject({ status: 404 });
  });
});
