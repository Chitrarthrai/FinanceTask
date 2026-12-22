import { addMonthsClamped, fromMinor, TransactionInputSchema, type LocalDate, type TransactionInput } from "@financetask/core";
import type { ApiClient } from "../client";
import { unwrap } from "../errors";

/** Repeats a transaction monthly from the month after `date`; `date` itself is the one already saved. */
export async function createMonthlyRule(client: ApiClient, userId: string, input: TransactionInput, date: LocalDate): Promise<void> {
  const v = TransactionInputSchema.parse(input);
  const res = await client
    .from("recurring_rules")
    .insert({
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
      next_date: addMonthsClamped(date, 1),
    })
    .select("id");
  unwrap(res);
}
