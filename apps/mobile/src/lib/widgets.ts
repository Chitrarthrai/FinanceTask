import type { BudgetData, Task, Transaction } from "@financetask/api";
import { budgetOn, clock, dueParts, formatMoneyShort, leftToday, monthName, monthRange, shortDate, weekdayDate } from "@financetask/core";
import { hideAmounts } from "./prefs";

/** Everything the widgets show, for today and each day left in the month as it will be if nothing more is spent. */
export function widgetData(b: BudgetData, tasks: Task[], list: Transaction[] | undefined, hidden: boolean): object {
  const money = (v: number) => { const text = formatMoneyShort(v, b.currency); return hidden ? hideAmounts(text) : text; };
  const { end } = monthRange(b.today.slice(0, 7));
  const days: Record<string, object> = {};
  if (b.health !== "unconfigured") for (const { date } of b.timeline) {
    if (date < b.today || date > end) continue;
    const d = budgetOn(b.plan, b.spends, date), left = leftToday(d);
    days[date] = {
      left: money(Math.abs(left)), over: left < 0, part: d.dailyAllowance > 0 ? Math.min(1, Math.max(0, left / d.dailyAllowance)) : 0,
      pool: money(Math.abs(d.poolRemaining)), poolLabel: d.poolRemaining < 0 ? "Over this month by" : "Left this month", poolOf: `of ${money(d.pool)}`,
      poolPart: d.pool > 0 ? Math.max(0, (d.pool - d.poolRemaining) / d.pool) : 1, note: `${d.daysRemaining} ${d.daysRemaining === 1 ? "day" : "days"} left · ${money(d.dailyAllowance)} a day`,
    };
  }
  const top = Math.max(1, ...b.timeline.map((d) => d.spent ?? 0));
  const income = list?.filter((t) => t.type === "income" && t.reviewStatus === "approved").reduce((s, t) => s + t.amount, 0);
  return {
    zone: b.timezone, setup: b.health === "unconfigured", days,
    // Days are written out: "today" would be wrong tomorrow.
    tasks: tasks.slice(0, 3).map((t) => { const { date, time } = dueParts(t.dueAt, b.timezone); return { title: hidden ? hideAmounts(t.title) : t.title, due: date ? `${weekdayDate(date)}${time ? ` · ${clock(t.dueAt!, b.timezone)}` : ""}` : "No date" }; }),
    ...(income !== undefined && { month: {
      title: `${monthName(b.today.slice(0, 7))} so far`, range: `until ${shortDate(b.today)}`, income: money(income), spent: money(b.spentBeforeToday + b.spentToday), saved: money(b.savings),
      bars: b.timeline.map((d) => (d.spent === null ? -1 : d.spent / top)), over: b.timeline.map((d) => d.spent !== null && d.spent > d.allowance),
    } }),
  };
}
