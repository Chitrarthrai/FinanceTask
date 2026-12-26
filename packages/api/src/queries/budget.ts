import { BudgetSettingsInputSchema, fromMinor, monthOf, monthRange, type BudgetSettings, type BudgetSettingsInput, type BudgetVersion, type CurrencyCode, type LocalDate, type Minor, type SpendEntry } from "@financetask/core";
import type { ApiClient } from "../client";
import { ApiError, unwrap } from "../errors";
import {
  toBudgetSettings,
  toBudgetVersion,
  toCurrency,
  toKindHistory,
  toSpendEntry,
  toTransaction,
} from "../mappers";

export async function fetchBudgetInputs(
  client: ApiClient,
  userId: string,
  today: LocalDate,
): Promise<{ settings: BudgetSettings; plan: BudgetVersion[]; spends: SpendEntry[]; timezone: string; currency: CurrencyCode }> {
  const { start, end } = monthRange(monthOf(today));
  const [profile, settings, versions, categories, txs] = await Promise.all([
    client.from("profiles").select("timezone, currency").eq("id", userId).single(),
    client.from("budget_settings").select("*").eq("user_id", userId).maybeSingle(),
    client.from("budget_versions").select("*").eq("user_id", userId),
    client.from("categories").select("id, kind, kind_history"),
    client
      .from("transactions")
      .select("*")
      .gte("local_date", start)
      .lte("local_date", end)
      .is("deleted_at", null)
      .eq("review_status", "approved")
      .eq("type", "expense"),
  ]);
  const p = unwrap(profile);
  if (settings.error) throw new ApiError(settings.error.message, { code: settings.error.code, status: settings.status });
  const kinds = new Map(unwrap(categories).map((c) => [c.id, { kind: c.kind, kindHistory: toKindHistory(c.kind_history) }]));
  return {
    settings: toBudgetSettings(settings.data),
    plan: unwrap(versions).map(toBudgetVersion),
    spends: unwrap(txs).map((r) => toSpendEntry(toTransaction(r), kinds)),
    timezone: p.timezone,
    currency: toCurrency(p.currency),
  };
}

export async function saveBudgetSettings(client: ApiClient, userId: string, input: BudgetSettingsInput, alreadySpent?: Minor): Promise<void> {
  const v = BudgetSettingsInputSchema.parse(input);
  const lines = (ls: BudgetSettingsInput["fixed"]) => ls.map((l) => ({
    name: l.name,
    amount: fromMinor(l.amount),
    ...(l.yearly !== undefined && { yearly: fromMinor(l.yearly) }),
    ...(l.dueDay !== undefined && { due_day: l.dueDay }),
    ...(l.dueMonth !== undefined && { due_month: l.dueMonth }),
    ...(l.categoryId !== undefined && { category_id: l.categoryId }),
  }));
  const res = await client
    .from("budget_settings")
    .upsert({
      user_id: userId,
      monthly_salary: fromMinor(v.monthlySalary),
      fixed_items: lines(v.fixed),
      variable_items: lines(v.variable),
      savings_mode: v.savings.mode,
      savings_value: v.savings.mode === "amount" ? fromMinor(v.savings.value) : v.savings.value,
      emergency_fund: fromMinor(v.emergencyFund),
      ...(v.salaryDay !== undefined && { salary_day: v.salaryDay }),
      ...(alreadySpent !== undefined && { already_spent: fromMinor(alreadySpent) }),
    })
    .select("user_id");
  if (unwrap(res).length === 0) throw new ApiError("Budget was not saved", { status: 404 });
}
