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
    let s = costStatus(line, payments ?? [], today);
    // Whether it was paid can't be known, so it isn't called late: the next time is what is still to come.
    if (!payments && s.due && s.due < today) s = { ...costStatus(line, [{ localDate: s.due, amount: 1 }], today), billed: 0 };
    const whole = line.yearly ?? line.amount;
    const base = { key: `cost-${i}`, name: line.name, categoryId };
    if (s.billed > 0 && s.expected > 0) return [{ ...base, amount: s.expected, due: null, note: "More expected this month", late: false }];
    if (!s.due) return s.expected > 0 && line.yearly === undefined ? [{ ...base, amount: whole, due: null, note: `${monthName(today.slice(0, 7))} · no due day set`, late: false }] : [];
    if (s.due > last || whole === 0) return [];
    return [{ ...base, amount: whole, due: s.due, late: s.due < today, note: `${s.due < today ? "Was due" : "Due"} ${day(s.due)}${estimate ? " · estimate" : line.yearly !== undefined ? " · once a year" : ""}` }];
  });
  const said = (r: Repeating) => `${day(r.nextDate)} · added ${r.frequency}`;
  const name = (s: string) => s.trim().toLowerCase(), paid = new Set<string>();
  // By name first, so a repeat that only shares the category doesn't take its place.
  const pairs = [
    (r: Repeating, x: Bill) => name(r.title) === name(x.name),
    (r: Repeating, x: Bill) => r.categoryId !== null && r.categoryId === x.categoryId && (r.frequency === "monthly" || r.frequency === "yearly") && (r.amount === x.amount || r.nextDate === x.due),
  ];
  const ahead = repeats.filter((r) => r.nextDate <= last), taken = new Set<string>();
  for (const pays of pairs) for (const r of ahead) {
    const x = taken.has(r.id) ? undefined : planned.find((p) => !paid.has(p.key) && pays(r, p));
    if (!x) continue;
    taken.add(r.id);
    paid.add(x.key);
    // What gets added is the repeat's amount on the repeat's day. A cost that is late stays late.
    if (x.due && !x.late && (r.amount !== x.amount || r.nextDate !== x.due) && r.frequency !== "daily" && r.frequency !== "weekly") Object.assign(x, { amount: r.amount, due: r.nextDate, note: said(r) });
  }
  const own = ahead.filter((r) => !taken.has(r.id))
    .map((r) => ({ key: r.id, name: r.title, categoryId: r.categoryId, amount: r.amount, due: r.nextDate, late: false, note: said(r) }));
  const at = (b: Bill) => b.due ?? `${today.slice(0, 7)}-32`; // after the days of this month
  return [...planned, ...own].sort((a, b) => (at(a) < at(b) ? -1 : at(a) > at(b) ? 1 : b.amount - a.amount));
}
