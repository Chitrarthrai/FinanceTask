import { monthOf, monthRange, type BudgetSettings, type CurrencyCode, type LocalDate, type SpendEntry } from "@financetask/core";
import type { ApiClient } from "../client";
import { ApiError, unwrap } from "../errors";
import {
  toBudgetSettings,
  toCurrency,
  toSpendEntry,
  toTransaction,
  type CategoryKind,
} from "../mappers";

export async function fetchBudgetInputs(
  client: ApiClient,
  userId: string,
  today: LocalDate,
): Promise<{ settings: BudgetSettings; spends: SpendEntry[]; timezone: string; currency: CurrencyCode }> {
  const { start, end } = monthRange(monthOf(today));
  const [profile, settings, categories, txs] = await Promise.all([
    client.from("profiles").select("timezone, currency").eq("id", userId).single(),
    client.from("budget_settings").select("*").eq("user_id", userId).maybeSingle(),
    client.from("categories").select("id, kind"),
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
  const kinds = new Map<string, CategoryKind>(unwrap(categories).map((c) => [c.id, c.kind]));
  return {
    settings: toBudgetSettings(settings.data),
    spends: unwrap(txs).map((r) => toSpendEntry(toTransaction(r), kinds)),
    timezone: p.timezone,
    currency: toCurrency(p.currency),
  };
}
