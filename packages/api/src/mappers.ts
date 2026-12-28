import {
  toMinor,
  type BudgetLine,
  type BudgetSettings,
  type CurrencyCode,
  type LocalDate,
  type Minor,
  type SpendEntry,
} from "@financetask/core";
import type { Database } from "./database.types";

export type CategoryKind = "fixed" | "variable" | "pocket" | "income";

export interface Transaction {
  id: string;
  type: "expense" | "income";
  amount: Minor;
  title: string;
  categoryId: string | null;
  occurredAt: string;
  localDate: LocalDate;
  source: "manual" | "recurring" | "ai" | "shared_sms";
  reviewStatus: "pending" | "approved" | "rejected";
  paymentMethod: string | null;
  notes: string | null;
  receiptPath: string | null;
}

export type TransactionRow = Database["public"]["Tables"]["transactions"]["Row"];
export type BudgetSettingsRow = Database["public"]["Tables"]["budget_settings"]["Row"];

/** numeric(12,2) rupees (a JSON number from PostgREST) to paise, via the decimal string. */
export const rupeesToMinor = (v: number | string): Minor => toMinor(String(v));

export function toTransaction(row: TransactionRow): Transaction {
  return {
    id: row.id,
    type: row.type,
    amount: rupeesToMinor(row.amount),
    title: row.title,
    categoryId: row.category_id,
    occurredAt: row.occurred_at,
    localDate: row.local_date,
    source: row.source,
    reviewStatus: row.review_status,
    paymentMethod: row.payment_method,
    notes: row.notes,
    receiptPath: row.receipt_path,
  };
}

export function toSpendEntry(
  tx: Pick<Transaction, "type" | "amount" | "localDate" | "categoryId">,
  categoryKindById: Map<string, CategoryKind>,
): SpendEntry {
  const kind = tx.categoryId === null ? null : (categoryKindById.get(tx.categoryId) ?? null);
  return {
    amount: tx.amount,
    localDate: tx.localDate,
    countsAgainstPocket: tx.type === "expense" && (kind === null || kind === "pocket"),
  };
}

function toLines(items: unknown): BudgetLine[] {
  if (!Array.isArray(items)) return [];
  return items.map((it) => {
    const o = (it ?? {}) as { name?: unknown; amount?: unknown };
    const amount = typeof o.amount === "number" || typeof o.amount === "string" ? o.amount : 0;
    return { name: String(o.name ?? ""), amount: rupeesToMinor(amount) };
  });
}

/** A user with no budget row yet gets a zeroed (unconfigured) budget. */
export function toBudgetSettings(row: BudgetSettingsRow | null): BudgetSettings {
  if (!row) {
    return {
      monthlySalary: 0,
      fixed: [],
      variable: [],
      savings: { mode: "percent", value: 0 },
      emergencyFund: 0,
    };
  }
  return {
    monthlySalary: rupeesToMinor(row.monthly_salary),
    fixed: toLines(row.fixed_items),
    variable: toLines(row.variable_items),
    savings:
      row.savings_mode === "amount"
        ? { mode: "amount", value: rupeesToMinor(row.savings_value) }
        : { mode: "percent", value: Number(row.savings_value) },
    emergencyFund: rupeesToMinor(row.emergency_fund),
  };
}

export const toCurrency = (c: string): CurrencyCode => c as CurrencyCode;
