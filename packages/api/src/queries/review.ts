import { addDays, fromMinor, TransactionInputSchema, type LocalDate, type TransactionInput } from "@financetask/core";
import type { ApiClient } from "../client";
import { ApiError, unwrap } from "../errors";
import { toTransaction, type Transaction } from "../mappers";
import { toColumns } from "./transactions";

/** A transaction that counts nowhere until it is approved, with the message it came from. */
export interface Waiting extends Transaction { rawText: string | null }
export interface Payee { upiId: string; name: string; categoryId: string | null }

/** From every month, oldest first. */
export async function listWaiting(client: ApiClient): Promise<Waiting[]> {
  const res = await client.from("transactions").select("*").is("deleted_at", null).eq("review_status", "pending").order("occurred_at", { ascending: true });
  return unwrap(res).map((r) => ({ ...toTransaction(r), rawText: r.raw_text }));
}

/** Approves with the details as corrected, or rejects. The message itself isn't kept once it is decided. */
export async function decide(client: ApiClient, id: string, input: TransactionInput | null): Promise<void> {
  const patch = input ? { ...toColumns(TransactionInputSchema.parse(input)), review_status: "approved" as const } : { review_status: "rejected" as const };
  const res = await client.from("transactions").update({ ...patch, raw_text: null }).eq("id", id).select("id");
  if (unwrap(res).length === 0) throw new ApiError("Transaction not found", { code: "PGRST116", status: 404 });
}

/** Puts a decided one back as it was. */
export async function undecide(client: ApiClient, was: Waiting): Promise<void> {
  const { type, amount, title, categoryId, occurredAt, paymentMethod, notes, rawText } = was;
  const res = await client.from("transactions").update({ type, amount: fromMinor(amount), title, category_id: categoryId, occurred_at: occurredAt, payment_method: paymentMethod, notes, raw_text: rawText, review_status: "pending" }).eq("id", was.id).select("id");
  if (unwrap(res).length === 0) throw new ApiError("Transaction not found", { code: "PGRST116", status: 404 });
}

/** Approved ones with the same amount, the same day or a day either side: a bank's message can come after midnight. */
export async function findTwins(client: ApiClient, { type, amount, date }: { type: Transaction["type"]; amount: number; date: LocalDate }): Promise<Transaction[]> {
  const res = await client.from("transactions").select("*").is("deleted_at", null).eq("review_status", "approved").eq("type", type).eq("amount", fromMinor(amount))
    .gte("local_date", addDays(date, -1)).lte("local_date", addDays(date, 1)).order("occurred_at", { ascending: false }).limit(5);
  return unwrap(res).map(toTransaction);
}

export async function listPayees(client: ApiClient): Promise<Payee[]> {
  return unwrap(await client.from("payee_names").select("upi_id, name, category_id")).map((r) => ({ upiId: r.upi_id, name: r.name, categoryId: r.category_id }));
}

export async function rememberPayee(client: ApiClient, userId: string, p: Payee): Promise<void> {
  const res = await client.from("payee_names").upsert({ user_id: userId, upi_id: p.upiId.toLowerCase(), name: p.name.trim().slice(0, 80), category_id: p.categoryId }).select("upi_id");
  if (unwrap(res).length === 0) throw new ApiError("Name was not saved", { status: 404 });
}
