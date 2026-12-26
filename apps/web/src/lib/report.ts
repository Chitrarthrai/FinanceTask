import { categoryUse, toSpendEntry, type BudgetData, type Category, type Transaction } from "@financetask/api";
import { formatMoneyShort, settingsOn, yearMonths, type BudgetVersion, type LocalDate, type YearMonth } from "@financetask/core";

export interface Line { name: string; planned: number | null; actual: number | null; diff: string; tone?: "good" | "bad" }

/** A month's budget line by line, next to what was logged. */
export function reportLines(b: BudgetData, categories: Category[], transactions: Transaction[], past: boolean): Line[] {
  const s = settingsOn(b.plan, b.today), budgeted = b.health !== "unconfigured", money = (m: number) => formatMoneyShort(m, b.currency);
  const uses = categoryUse(categories, transactions.filter((t) => t.localDate <= b.today), s, b.today);
  const paid = (kind: "fixed" | "variable") => uses.filter((u) => u.kind === kind).reduce((t, u) => t + u.spent, 0);
  const income = transactions.filter((t) => t.type === "income" && t.reviewStatus === "approved" && t.localDate <= b.today).reduce((t, x) => t + x.amount, 0);
  const total = (ls: { amount: number }[]) => ls.reduce((t, l) => t + l.amount, 0);
  const plan = (v: number) => (budgeted ? v : null);
  const cost = (planned: number, actual: number): Pick<Line, "diff" | "tone"> => (!budgeted || planned === actual ? { diff: "—" } : actual < planned ? { diff: `${money(planned - actual)} ${past ? "less" : "to come"}` } : { diff: `${money(actual - planned)} more`, tone: "bad" });
  const spent = b.spentBeforeToday + b.spentToday, fixed = total(s.fixed), variable = total(s.variable);
  return [
    { name: "Income", planned: plan(s.monthlySalary), actual: income, ...(!budgeted || income === s.monthlySalary ? { diff: "—" } : income > s.monthlySalary ? { diff: `${money(income - s.monthlySalary)} more`, tone: "good" as const } : { diff: `${money(s.monthlySalary - income)} ${past ? "less" : "to come"}` }) },
    { name: "Fixed costs", planned: plan(fixed), actual: paid("fixed"), ...cost(fixed, paid("fixed")) },
    { name: "Changing bills", planned: plan(variable), actual: paid("variable"), ...cost(variable, paid("variable")) },
    ...(budgeted ? [{ name: s.savings.mode === "percent" ? `Savings ${s.savings.value}%` : "Savings", planned: b.savings, actual: null, diff: "Set aside in your plan" }] : []),
    { name: "Pocket money", planned: plan(b.pool), actual: spent, ...(!budgeted ? { diff: "—" } : b.poolRemaining < 0 ? { diff: `${money(-b.poolRemaining)} over`, tone: "bad" as const } : { diff: `${money(b.poolRemaining)} left`, tone: "good" as const }) },
    ...(budgeted && s.emergencyFund > 0 ? [{ name: "Emergency fund", planned: s.emergencyFund, actual: b.emergencyRemaining, diff: b.emergencyUsed > 0 ? `${money(b.emergencyUsed)} used` : "Untouched", ...(b.emergencyUsed > 0 && { tone: "bad" as const }) }] : []),
    ...(budgeted && !past ? [{ name: "Allowance today", planned: b.dailyAllowance, actual: b.spentToday, ...(b.remainingToday < 0 ? { diff: `${money(-b.remainingToday)} over`, tone: "bad" as const } : { diff: `${money(b.remainingToday)} left`, tone: "good" as const }) }] : []),
  ];
}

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
