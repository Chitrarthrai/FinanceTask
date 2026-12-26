import type { BudgetLine } from "./budget";
import type { LocalDate } from "./dates";
import { addDays, monthName, nearDate, weekdayDate } from "./labels";
import type { Minor } from "./money";
import { costStatus } from "./plan";
import type { Frequency } from "./recurrence";

export interface Bill { key: string; name: string; categoryId: string | null; amount: Minor; /** Null: some time this month. */ due: LocalDate | null; note: string; late: boolean }
interface Cost { line: BudgetLine; estimate: boolean; categoryId: string | null; /** This month's payments; null when they can't be told apart. */ payments: { localDate: LocalDate; amount: Minor }[] | null }
interface Repeating { id: string; title: string; amount: Minor; categoryId: string | null; frequency: Frequency; nextDate: LocalDate }

const AHEAD = 31;

/** What is still to be paid, soonest first: costs in the budget, and expenses that add themselves. A repeat that pays a cost is listed once. */
export function billsAhead(costs: Cost[], repeats: Repeating[], today: LocalDate): Bill[] {
  const last = addDays(today, AHEAD);
  const day = (d: LocalDate) => (d.slice(0, 4) === today.slice(0, 4) ? weekdayDate(d) : nearDate(d, today));
  const planned = costs.flatMap(({ line, estimate, categoryId, payments }, i): Bill[] => {
    const s = costStatus(line, payments ?? [], today);
    const whole = line.yearly ?? line.amount;
    const base = { key: `cost-${i}`, name: line.name, categoryId };
    if (s.billed > 0 && s.expected > 0) return [{ ...base, amount: s.expected, due: null, note: "More expected this month", late: false }];
    if (!s.due) return s.expected > 0 && line.yearly === undefined ? [{ ...base, amount: whole, due: null, note: `${monthName(today.slice(0, 7))} · no due day set`, late: false }] : [];
    if (s.due > last || whole === 0) return [];
    if (s.due < today && !payments) return []; // it may well be paid
    return [{ ...base, amount: whole, due: s.due, late: s.due < today, note: `${s.due < today ? "Was due" : "Due"} ${day(s.due)}${estimate ? " · estimate" : line.yearly !== undefined ? " · once a year" : ""}` }];
  });
  const names = new Set(costs.map((c) => c.line.name.trim().toLowerCase()));
  const own = repeats.filter((r) => r.nextDate <= last && !names.has(r.title.trim().toLowerCase()))
    .map((r) => ({ key: r.id, name: r.title, categoryId: r.categoryId, amount: r.amount, due: r.nextDate, late: false, note: `${day(r.nextDate)} · added ${r.frequency}` }));
  const at = (b: Bill) => b.due ?? `${today.slice(0, 7)}-32`; // after the days of this month
  return [...planned, ...own].sort((a, b) => (at(a) < at(b) ? -1 : at(a) > at(b) ? 1 : b.amount - a.amount));
}
