import { computeBudget, type BudgetSettings, type SpendEntry } from "./budget";
import { daysInMonth, monthOf, type LocalDate } from "./dates";
import type { Minor } from "./money";

export interface TimelineDay {
  date: LocalDate;
  /** Pocket money spent that day; null for days still to come. */
  spent: Minor | null;
  /** The allowance that day started with; for future days, tomorrow's expected one. */
  allowance: Minor;
  /** The budget had not begun yet. */
  noBudget?: true;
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

/** Days so far that ended within the allowance they started with. A day that had nothing to spend is no achievement. */
export const daysUnderBudget = (timeline: TimelineDay[]): number =>
  timeline.filter((d) => !d.noBudget && d.spent !== null && d.allowance > 0 && d.spent <= d.allowance).length;

/** The spends with one matching entry taken out, to show the effect of a delete before the server answers. */
export function withoutSpend(spends: SpendEntry[], gone: SpendEntry): SpendEntry[] {
  const at = spends.findIndex((s) => s.localDate === gone.localDate && s.amount === gone.amount && s.countsAgainstPocket === gone.countsAgainstPocket);
  return at < 0 ? spends : [...spends.slice(0, at), ...spends.slice(at + 1)];
}
