import { computeBudget, type BudgetSettings, type SpendEntry } from "./budget";
import { daysInMonth, monthOf, type LocalDate } from "./dates";
import type { Minor } from "./money";

export interface TimelineDay {
  date: LocalDate;
  /** Pocket money spent that day; null for days still to come. */
  spent: Minor | null;
  /** The allowance that day started with; for future days, tomorrow's expected one. */
  allowance: Minor;
}

export function monthTimeline(settings: BudgetSettings, spends: SpendEntry[], today: LocalDate): TimelineDay[] {
  const future = computeBudget(settings, spends, today).tomorrowAllowance;
  return Array.from({ length: daysInMonth(today) }, (_, i) => {
    const date = `${monthOf(today)}-${String(i + 1).padStart(2, "0")}`;
    if (date > today) return { date, spent: null, allowance: future };
    const b = computeBudget(settings, spends, date);
    return { date, spent: b.spentToday, allowance: b.dailyAllowance };
  });
}
