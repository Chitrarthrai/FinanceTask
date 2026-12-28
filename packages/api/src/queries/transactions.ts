import { monthRange, parseAmount, TransactionInputSchema, fromMinor, type TransactionInput } from "@financetask/core";
import type { ApiClient } from "../client";
import type { Database } from "../database.types";
import { ApiError, unwrap } from "../errors";
import { toTransaction, type Transaction } from "../mappers";

export async function listTransactions(client: ApiClient, month: string): Promise<Transaction[]> {
  const { start, end } = monthRange(month);
  const res = await client
    .from("transactions")
    .select("*")
    .gte("local_date", start)
    .lte("local_date", end)
    .is("deleted_at", null)
    .order("occurred_at", { ascending: false })
    .order("created_at", { ascending: false }); // times are kept to the minute
  return unwrap(res).map(toTransaction);
}

export interface TransactionSearch { text: string; type?: Transaction["type"]; /** `null`: without a category. */ categoryId?: string | null; source?: Transaction["source"] }

/** The search as PostgREST reads it. Special signs in the text are searched for, not obeyed: ILIKE can't do that for `*`, a pattern can. */
export function searchFilter(text: string): string {
  const pattern = text.trim().replace(/[\\^$.*+?()[\]{}|]/g, "\\$&");
  const value = `"${pattern.replace(/[\\"]/g, "\\$&")}"`;
  const amount = parseAmount(text.replace(/₹/g, ""));
  return [`title.imatch.${value}`, `notes.imatch.${value}`, ...(amount === null ? [] : [`amount.eq.${fromMinor(amount)}`])].join(",");
}

export const SEARCH_LIMIT = 50;

/** Newest first, from every month. */
export async function searchTransactions(client: ApiClient, { text, type, categoryId, source }: TransactionSearch): Promise<Transaction[]> {
  let q = client.from("transactions").select("*").is("deleted_at", null).neq("review_status", "rejected").or(searchFilter(text));
  if (type) q = q.eq("type", type);
  if (source) q = q.eq("source", source);
  if (categoryId !== undefined) q = categoryId === null ? q.is("category_id", null) : q.eq("category_id", categoryId);
  return unwrap(await q.order("occurred_at", { ascending: false }).order("created_at", { ascending: false }).limit(SEARCH_LIMIT)).map(toTransaction);
}

// local_date is required by the generated Insert type, but the
// transactions_set_local_date trigger always overwrites it; never sent.
type TransactionInsert = Omit<Database["public"]["Tables"]["transactions"]["Insert"], "local_date">;

export const toColumns = (v: TransactionInput) => ({
  type: v.type,
  // numeric(12,2) rupees; fromMinor is exact for 2dp at this scale and toMinor round-trips it.
  amount: fromMinor(v.amount),
  title: v.title,
  category_id: v.categoryId,
  occurred_at: v.occurredAt,
  payment_method: v.paymentMethod ?? null,
  notes: v.notes ?? null,
});

export async function createTransaction(client: ApiClient, input: TransactionInput, source: "manual" | "shared_sms" | "ai" = "manual"): Promise<Transaction> {
  const v = TransactionInputSchema.parse(input); // throws ZodError before any client call
  const { data: auth, error: authError } = await client.auth.getUser();
  if (authError) throw new ApiError(authError.message, { code: authError.code, status: authError.status });
  if (!auth.user) throw new ApiError("Not signed in", { status: 401 });

  const row: TransactionInsert = {
    ...(v.id ? { id: v.id } : {}),
    user_id: auth.user.id, // no column default; RLS with check requires it
    ...toColumns(v),
    receipt_path: v.receiptPath ?? null,
    ...(source !== "manual" && { source }),
  };
  const res = await client
    .from("transactions")
    .insert(row as Database["public"]["Tables"]["transactions"]["Insert"])
    .select("*")
    .single();
  // An earlier try did arrive and only its answer was lost.
  if (v.id && res.error?.code === "23505") return updateTransaction(client, v.id, v);
  return toTransaction(unwrap(res));
}

/** Changes the editable fields. The receipt is only touched when the input carries one. */
export async function updateTransaction(client: ApiClient, id: string, input: TransactionInput): Promise<Transaction> {
  const v = TransactionInputSchema.parse(input);
  const res = await client
    .from("transactions")
    .update({ ...toColumns(v), ...(v.receiptPath === undefined ? {} : { receipt_path: v.receiptPath }) })
    .eq("id", id)
    .select("*");
  if (res.error?.code === "23505") throw new ApiError("That day already has this repeating entry. Pick another day.", { code: "23505", status: res.status, plain: true });
  const row = unwrap(res)[0];
  if (!row) throw new ApiError("Transaction not found", { code: "PGRST116", status: 404 });
  return toTransaction(row);
}

async function setDeletedAt(client: ApiClient, id: string, value: string | null): Promise<void> {
  const res = await client.from("transactions").update({ deleted_at: value }).eq("id", id).select("id");
  // RLS filters silently: zero rows updated means not found / not yours.
  if (unwrap(res).length === 0) throw new ApiError("Transaction not found", { code: "PGRST116", status: 404 });
}

export const softDeleteTransaction = (client: ApiClient, id: string) =>
  setDeletedAt(client, id, new Date().toISOString());

export const restoreTransaction = (client: ApiClient, id: string) => setDeletedAt(client, id, null);

