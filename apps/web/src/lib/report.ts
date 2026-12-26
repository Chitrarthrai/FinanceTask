import { toSpendEntry, type Category, type Transaction } from "@financetask/api";
import { yearMonths, type BudgetVersion, type LocalDate, type YearMonth } from "@financetask/core";

export { reportLines, type ReportLine as Line } from "@financetask/api";

export interface Year { months: YearMonth[]; categories: { id: string | null; name: string; color: string | null; amount: number }[]; income: number; spent: number; saved: number; under: number; full: number }

/** A year's totals. Bills count as spending here, so income minus spent is what was kept. */
export function yearOf(year: string, plan: BudgetVersion[], categories: Category[], transactions: Transaction[], today: LocalDate): Year {
  const byId = new Map(categories.map((c) => [c.id, c]));
  const own = transactions.filter((t) => t.reviewStatus === "approved" && t.localDate <= today);
  const months = yearMonths(year, plan, own.map((t) => ({ localDate: t.localDate, amount: t.amount, income: t.type === "income", spend: toSpendEntry(t, byId) })), today);
  const spending = new Map<string | null, Year["categories"][number]>();
  for (const t of own) {
    if (t.type !== "expense") continue;
    const c = byId.get(t.categoryId ?? ""), id = c?.id ?? null, row = spending.get(id) ?? { id, name: c?.name ?? "No category", color: c?.color ?? null, amount: 0 };
    spending.set(id, { ...row, amount: row.amount + t.amount });
  }
  const sum = (k: "income" | "spent" | "saved") => months.reduce((s, m) => s + m[k], 0), full = months.filter((m) => m.closed && m.left !== null);
  return { months, categories: [...spending.values()].sort((a, b) => b.amount - a.amount), income: sum("income"), spent: sum("spent"), saved: sum("saved"), under: full.filter((m) => m.left! >= 0).length, full: full.length };
}
/** "₹1,150 over", "₹2,000 left" */
export const pocketText = (m: YearMonth, money: (v: number) => string) => (m.empty ? "Nothing logged" : m.left === null ? "No budget" : m.left < 0 ? `${money(-m.left)} over` : `${money(m.left)} left`);
export const signed = (v: number, money: (v: number) => string) => (v < 0 ? `−${money(-v)}` : money(v));
