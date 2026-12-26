import { formatMoneyShort, settingsOn } from "@financetask/core";
import type { BudgetData } from "./hooks";
import { categoryUse, type Category, type Transaction } from "./mappers";

export interface ReportLine { name: string; planned: number | null; actual: number | null; diff: string; tone?: "good" | "bad" }

/** A month's budget line by line, next to what was logged. */
export function reportLines(b: BudgetData, categories: Category[], transactions: Transaction[], past: boolean): ReportLine[] {
  const s = settingsOn(b.plan, b.today), budgeted = b.health !== "unconfigured", money = (m: number) => formatMoneyShort(m, b.currency);
  const uses = categoryUse(categories, transactions.filter((t) => t.localDate <= b.today), s, b.today);
  const paid = (kind: "fixed" | "variable") => uses.filter((u) => u.kind === kind).reduce((t, u) => t + u.spent, 0);
  const income = transactions.filter((t) => t.type === "income" && t.reviewStatus === "approved" && t.localDate <= b.today).reduce((t, x) => t + x.amount, 0);
  const total = (ls: { amount: number }[]) => ls.reduce((t, l) => t + l.amount, 0);
  const plan = (v: number) => (budgeted ? v : null);
  const cost = (planned: number, actual: number): Pick<ReportLine, "diff" | "tone"> => (!budgeted || planned === actual ? { diff: "—" } : actual < planned ? { diff: `${money(planned - actual)} ${past ? "less" : "to come"}` } : { diff: `${money(actual - planned)} more`, tone: "bad" });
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

/** The shop that took most of a category: at least two payments and a third of the money. */
export function topShop(list: Transaction[], id: string | null) {
  const own = list.filter((t) => t.categoryId === id && t.type === "expense" && t.reviewStatus === "approved");
  const shops = new Map<string, { name: string; amount: number; count: number }>();
  for (const t of own) {
    // "Swiggy · dinner" and "Swiggy · lunch" are one shop.
    const name = t.title.split(" · ")[0].trim(), key = name.toLowerCase(), s = shops.get(key) ?? { name, amount: 0, count: 0 };
    shops.set(key, { ...s, amount: s.amount + t.amount, count: s.count + 1 });
  }
  const top = [...shops.values()].sort((a, b) => b.amount - a.amount)[0];
  return top && top.count > 1 && top.amount * 3 >= own.reduce((s, t) => s + t.amount, 0) ? top : null;
}
