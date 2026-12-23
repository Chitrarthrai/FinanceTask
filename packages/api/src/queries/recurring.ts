import { fromMinor, nextOccurrence, TransactionInputSchema, type Frequency, type LocalDate, type TransactionInput } from "@financetask/core";
import type { ApiClient } from "../client";
import { ApiError, unwrap } from "../errors";
import type { Transaction } from "../mappers";

export interface Repeat {
  id: string;
  frequency: Frequency | "none";
  nextDate: LocalDate;
  active: boolean;
}

export async function listRepeats(client: ApiClient): Promise<Repeat[]> {
  const res = await client.from("recurring_rules").select("id, frequency, next_date, active");
  return unwrap(res).map((r) => ({ id: r.id, frequency: r.frequency, nextDate: r.next_date, active: r.active }));
}

/**
 * Repeats a saved transaction every month, from the first date after `today`, so an old date never back-fills.
 * The rule takes the transaction's own id, so trying again can't create a second one.
 */
export async function startMonthly(
  client: ApiClient, userId: string, tx: Pick<Transaction, "id" | "recurringRuleId">, input: TransactionInput, date: LocalDate, today: LocalDate,
): Promise<void> {
  const v = TransactionInputSchema.parse(input);
  const id = tx.recurringRuleId ?? tx.id;
  const res = await client
    .from("recurring_rules")
    .upsert({
      id,
      user_id: userId,
      template: {
        type: v.type,
        amount: fromMinor(v.amount),
        title: v.title,
        category_id: v.categoryId,
        payment_method: v.paymentMethod ?? null,
        notes: v.notes ?? null,
      },
      frequency: "monthly",
      anchor_date: date,
      next_date: nextOccurrence({ frequency: "monthly", anchorDate: date }, date > today ? date : today),
      active: true,
    })
    .select("id");
  unwrap(res);
  if (tx.recurringRuleId) return;
  const linked = await client.from("transactions").update({ recurring_rule_id: id }).eq("id", tx.id).select("id");
  if (unwrap(linked).length === 0) throw new ApiError("Transaction not found", { code: "PGRST116", status: 404 });
}

/** Pauses a repeat. What it already added stays. */
export async function stopRepeat(client: ApiClient, id: string): Promise<void> {
  const res = await client.from("recurring_rules").update({ active: false }).eq("id", id).select("id");
  if (unwrap(res).length === 0) throw new ApiError("Repeat not found", { code: "PGRST116", status: 404 });
}
