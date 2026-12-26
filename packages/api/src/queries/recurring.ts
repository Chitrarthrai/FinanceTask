import { fromMinor, nextOccurrence, TransactionInputSchema, type Frequency, type LocalDate, type TransactionInput } from "@financetask/core";
import type { ApiClient } from "../client";
import { ApiError, unwrap } from "../errors";
import type { Database, Json } from "../database.types";
import { rupeesToMinor, type Transaction } from "../mappers";

export interface Repeat {
  id: string;
  frequency: Frequency | "none";
  nextDate: LocalDate;
  active: boolean;
  anchorDate: LocalDate;
  type: Transaction["type"];
  title: string;
  amount: number;
  categoryId: string | null;
  /** What each new row is made from, as stored. */
  template: Record<string, Json | undefined>;
}

export async function listRepeats(client: ApiClient): Promise<Repeat[]> {
  // One with an end date was stopped for good.
  const res = await client.from("recurring_rules").select("id, frequency, next_date, active, anchor_date, template").is("end_date", null);
  return unwrap(res).map((r) => {
    const t = (r.template ?? {}) as Repeat["template"];
    return {
      id: r.id, frequency: r.frequency, nextDate: r.next_date, active: r.active, anchorDate: r.anchor_date, template: t,
      type: t.type === "income" ? "income" : "expense", title: String(t.title ?? ""), amount: rupeesToMinor(Number(t.amount ?? 0)), categoryId: typeof t.category_id === "string" ? t.category_id : null,
    };
  });
}

/**
 * Repeats a saved transaction, from the first date after `today`, so an old date never back-fills.
 * The rule takes the transaction's own id, so trying again can't create a second one.
 */
export async function startRepeat(
  client: ApiClient, userId: string, tx: Pick<Transaction, "id" | "recurringRuleId">, input: TransactionInput, date: LocalDate, today: LocalDate, frequency: Frequency,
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
      frequency,
      anchor_date: date,
      next_date: nextOccurrence({ frequency, anchorDate: date }, date > today ? date : today),
      active: true,
      end_date: null,
    })
    .select("id");
  unwrap(res);
  if (tx.recurringRuleId) return;
  const linked = await client.from("transactions").update({ recurring_rule_id: id }).eq("id", tx.id).select("id");
  if (unwrap(linked).length === 0) throw new ApiError("Transaction not found", { code: "PGRST116", status: 404 });
}

/** Stops a repeat for good. What it already added stays. */
export const stopRepeat = (client: ApiClient, r: Pick<Repeat, "id"> & { anchorDate?: LocalDate }, today: LocalDate): Promise<void> =>
  // The database wants it to end no earlier than it begins.
  patchRepeat(client, r.id, { active: false, end_date: r.anchorDate && r.anchorDate > today ? r.anchorDate : today });

export type RepeatChange = Partial<Pick<Repeat, "amount" | "active" | "frequency" | "anchorDate" | "nextDate">>;

/** Changes what it adds from now on. `r` as it was brings everything back, a stopped one too. */
export async function changeRepeat(client: ApiClient, r: Repeat, change: RepeatChange): Promise<void> {
  const next = { ...r, ...change };
  await patchRepeat(client, r.id, {
    active: next.active, end_date: null, anchor_date: next.anchorDate, next_date: next.nextDate, template: { ...r.template, amount: fromMinor(next.amount) },
    ...(next.frequency !== "none" && { frequency: next.frequency }),
  });
}

async function patchRepeat(client: ApiClient, id: string, patch: Database["public"]["Tables"]["recurring_rules"]["Update"]): Promise<void> {
  const res = await client.from("recurring_rules").update(patch).eq("id", id).select("id");
  if (unwrap(res).length === 0) throw new ApiError("Repeat not found", { code: "PGRST116", status: 404 });
}
