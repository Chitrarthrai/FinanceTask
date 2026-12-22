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
  /** The repeat this row belongs to. It may be paused; see `Repeat.active`. */
  recurringRuleId: string | null;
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
    recurringRuleId: row.recurring_rule_id,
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

export interface Category {
  id: string;
  name: string;
  kind: CategoryKind;
  color: string | null;
  icon: string | null;
  monthlyLimit: Minor | null;
}
type Tables = Database["public"]["Tables"];

export const toCategory = (r: Tables["categories"]["Row"]): Category => ({
  id: r.id,
  name: r.name,
  kind: r.kind,
  color: r.color,
  icon: r.icon,
  monthlyLimit: r.monthly_limit === null ? null : rupeesToMinor(r.monthly_limit),
});

export interface Task {
  id: string;
  title: string;
  status: Tables["tasks"]["Row"]["status"];
  priority: Tables["tasks"]["Row"]["priority"];
  dueAt: string | null;
}
export const toTask = (r: Pick<Tables["tasks"]["Row"], "id" | "title" | "status" | "priority" | "due_at">): Task => ({
  id: r.id,
  title: r.title,
  status: r.status,
  priority: r.priority,
  dueAt: r.due_at,
});

export interface Profile {
  fullName: string | null;
  timezone: string;
  currency: CurrencyCode;
  isDemo: boolean;
  email: string | null;
}

export interface CategorySpend {
  id: string | null;
  name: string;
  color: string | null;
  amount: Minor;
  limit: Minor | null;
}

/** Pocket-money spend per category, largest first. Spend without a category counts as pocket money. */
export function pocketSpendByCategory(transactions: Transaction[], categories: Category[]): CategorySpend[] {
  const byId = new Map(categories.map((c) => [c.id, c]));
  const kinds = new Map(categories.map((c) => [c.id, c.kind]));
  const out = new Map<string | null, CategorySpend>();
  for (const t of transactions) {
    if (t.reviewStatus !== "approved" || !toSpendEntry(t, kinds).countsAgainstPocket) continue;
    const c = t.categoryId === null ? undefined : byId.get(t.categoryId);
    const row = out.get(c?.id ?? null) ?? {
      id: c?.id ?? null,
      name: c?.name ?? "No category",
      color: c?.color ?? null,
      amount: 0,
      limit: c?.monthlyLimit ?? null,
    };
    row.amount += t.amount;
    out.set(row.id, row);
  }
  return [...out.values()].sort((a, b) => b.amount - a.amount || a.name.localeCompare(b.name));
}
