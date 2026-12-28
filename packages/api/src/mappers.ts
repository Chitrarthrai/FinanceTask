import {
  toMinor,
  type BudgetLine,
  type BudgetSettings,
  type BudgetVersion,
  type CurrencyCode,
  type LocalDate,
  type Minor,
  type QuietHours,
  type SpendEntry,
  type TaskInput,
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
export type BudgetVersionRow = Database["public"]["Tables"]["budget_versions"]["Row"];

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
  categories: Map<string, Grouped>,
): SpendEntry {
  const c = tx.categoryId === null ? undefined : categories.get(tx.categoryId);
  const counts = (kind?: CategoryKind) => tx.type === "expense" && (kind === undefined || kind === "pocket");
  return {
    amount: tx.amount,
    localDate: tx.localDate,
    countsAgainstPocket: counts(c?.kind),
    ...(c?.kindHistory?.length ? { countedBefore: c.kindHistory.map((h) => ({ until: h.until, counts: counts(h.kind) })) } : {}),
  };
}

type Grouped = Pick<Category, "kind" | "kindHistory">;

/** The group a category was in on `day`. */
export const kindOn = (c: Grouped, day: LocalDate): CategoryKind =>
  c.kindHistory?.filter((h) => h.until >= day).sort((a, b) => (a.until < b.until ? -1 : 1))[0]?.kind ?? c.kind;

export const toKindHistory = (v: unknown): KindUntil[] => (Array.isArray(v) ? (v as KindUntil[]) : []);

/** The category a cost's payments are filed under: the linked one, or else the bill category with the same name. */
export function lineCategory(line: BudgetLine, categories: Category[]): Category | undefined {
  const name = line.name.trim().toLowerCase();
  return categories.find((c) => c.id === line.categoryId)
    ?? categories.find((c) => (c.kind === "fixed" || c.kind === "variable") && c.name.trim().toLowerCase() === name);
}

function toLines(items: unknown): BudgetLine[] {
  if (!Array.isArray(items)) return [];
  return items.map((it) => {
    const o = (it ?? {}) as Record<string, unknown>;
    const isAmount = (v: unknown) => typeof v === "number" || typeof v === "string";
    return {
      name: String(o.name ?? ""),
      amount: isAmount(o.amount) ? rupeesToMinor(o.amount as number) : 0,
      ...(isAmount(o.yearly) && { yearly: rupeesToMinor(o.yearly as number) }),
      ...(typeof o.due_day === "number" && { dueDay: o.due_day }),
      ...(typeof o.due_month === "number" && { dueMonth: o.due_month }),
      ...(typeof o.category_id === "string" && { categoryId: o.category_id }),
    };
  });
}

/** A user with no budget row yet gets a zeroed (unconfigured) budget. */
export function toBudgetSettings(row: BudgetSettingsRow | BudgetVersionRow | null): BudgetSettings {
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
    ...("salary_day" in row && { salaryDay: row.salary_day }),
  };
}

export const toBudgetVersion = (row: BudgetVersionRow): BudgetVersion => ({
  startsOn: row.starts_on,
  settings: toBudgetSettings(row),
  alreadySpent: rupeesToMinor(row.already_spent),
});

export const toCurrency = (c: string): CurrencyCode => c as CurrencyCode;

/** The group a category was in, up to and including a day. */
export interface KindUntil { kind: CategoryKind; until: LocalDate }

export interface Category {
  id: string;
  name: string;
  kind: CategoryKind;
  /** Missing or empty when it has always been in the same group. */
  kindHistory?: KindUntil[];
  color: string | null;
  icon: string | null;
  monthlyLimit: Minor | null;
}
type Tables = Database["public"]["Tables"];

export const toCategory = (r: Tables["categories"]["Row"]): Category => ({
  id: r.id,
  name: r.name,
  kind: r.kind,
  kindHistory: toKindHistory(r.kind_history),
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
  description: string | null;
  remindMinutesBefore: TaskInput["remindMinutesBefore"];
  repeat: Tables["tasks"]["Row"]["repeat"];
  categoryId: string | null;
  tags: string[];
  notDoneReason: string | null;
  completedAt: string | null;
  updatedAt: string;
  /** The task this one follows: the one before in a series, or the one it was rescheduled from. */
  followsId: string | null;
  /** The day a repeating task counts from: one from the 31st goes back to the 31st after a short month. */
  seriesAnchor: string | null;
}
export const toTask = (r: Tables["tasks"]["Row"]): Task => ({
  id: r.id,
  title: r.title,
  status: r.status,
  priority: r.priority,
  dueAt: r.due_at,
  description: r.description,
  remindMinutesBefore: r.remind_minutes_before as Task["remindMinutesBefore"],
  repeat: r.repeat,
  categoryId: r.category_id,
  tags: r.tags,
  notDoneReason: r.not_done_reason,
  completedAt: r.completed_at,
  updatedAt: r.updated_at,
  followsId: r.repeats_task_id,
  seriesAnchor: r.series_anchor,
});

export interface Profile {
  fullName: string | null;
  timezone: string;
  currency: CurrencyCode;
  /** The first day of a calendar week: 1 Monday, 0 Sunday. */
  weekStart: 0 | 1;
  /** Where the photo is in storage, or null. */
  avatarPath: string | null;
  quietHours: QuietHours | null;
  isDemo: boolean;
  email: string | null;
}

export interface CategoryUse {
  category: Category;
  /** The group it was in on that day. */
  kind: CategoryKind;
  spent: Minor;
  count: number;
  /** Its limit, or for a bill what the budget holds back for it. */
  planned: Minor | null;
  /** The budget's costs that are paid from it. */
  lines: BudgetLine[];
  payments: { localDate: LocalDate; amount: Minor }[];
}

/** What went through every category in one month, as it stood on `day`. For income categories, what came in. */
export function categoryUse(categories: Category[], transactions: Transaction[], budget: Pick<BudgetSettings, "fixed" | "variable">, day: LocalDate): CategoryUse[] {
  const costs = [...budget.fixed, ...budget.variable].map((line) => ({ line, id: lineCategory(line, categories)?.id }));
  return categories.map((category) => {
    const kind = kindOn(category, day);
    const payments = transactions.filter((t) => t.categoryId === category.id && t.reviewStatus === "approved" && (t.type === "income") === (kind === "income")).map((t) => ({ localDate: t.localDate, amount: t.amount }));
    const spent = payments.reduce((s, p) => s + p.amount, 0);
    const lines = kind === "fixed" || kind === "variable" ? costs.filter((c) => c.id === category.id).map((c) => c.line) : [];
    // A yearly cost is held back a month at a time, until the month it is paid in full.
    const held = lines.reduce((s, l) => s + (l.yearly !== undefined && spent > 0 ? l.yearly : l.amount), 0);
    return { category, kind, spent, count: payments.length, planned: lines.length ? held : kind === "income" ? null : category.monthlyLimit, lines, payments };
  });
}

/** What costs of the budget come to in a month: a yearly one counts in full once it is being paid, as in `categoryUse`. */
export function plannedCosts(costs: BudgetLine[], uses: CategoryUse[]): Minor {
  const paid = new Set(uses.filter((u) => u.spent > 0).flatMap((u) => u.lines));
  return costs.reduce((s, l) => s + (l.yearly !== undefined && paid.has(l) ? l.yearly : l.amount), 0);
}

export interface CategorySpend {
  id: string | null;
  name: string;
  color: string | null;
  amount: Minor;
  limit: Minor | null;
}

/** Pocket-money spend per category, largest first, in the groups that counted on `day`. Spend without a category counts as pocket money. */
export function pocketSpendByCategory(transactions: Transaction[], categories: Category[], day: LocalDate): CategorySpend[] {
  const byId = new Map(categories.map((c) => [c.id, c]));
  const kinds = new Map(categories.map((c) => [c.id, { kind: kindOn(c, day) }]));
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
