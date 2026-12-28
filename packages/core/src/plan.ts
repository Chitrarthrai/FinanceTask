import { computeBudget, type BudgetLine, type BudgetResult, type BudgetSettings, type SpendEntry } from "./budget";
import { addMonthsClamped, monthOf, monthRange, type LocalDate } from "./dates";
import type { Minor } from "./money";
import { nextOccurrence } from "./recurrence";
import type { TimelineDay } from "./timeline";

/** The budget from one day on, until a later version takes over. */
export interface BudgetVersion {
  startsOn: LocalDate;
  settings: BudgetSettings;
  /** Pocket money already gone, and not logged here, when the first budget began partway through a month. */
  alreadySpent: Minor;
}

const NO_BUDGET: BudgetSettings = { monthlySalary: 0, fixed: [], variable: [], savings: { mode: "percent", value: 0 }, emergencyFund: 0 };

const versionOn = (plan: BudgetVersion[], day: LocalDate): BudgetVersion | undefined =>
  plan.reduce<BudgetVersion | undefined>((best, v) => (v.startsOn <= day && (!best || v.startsOn > best.startsOn) ? v : best), undefined);

export const settingsOn = (plan: BudgetVersion[], day: LocalDate): BudgetSettings => versionOn(plan, day)?.settings ?? NO_BUDGET;

const dayAfter = (day: LocalDate) => nextOccurrence({ frequency: "daily", anchorDate: day }, day);

/**
 * The plan once `settings` are saved, and the day they count from. A change starts tomorrow; a first budget
 * starts today and can be corrected that day. The same rule as record_budget_version() in the database.
 */
export function planAfter(plan: BudgetVersion[], settings: BudgetSettings, today: LocalDate, spentBefore?: Minor): { startsOn: LocalDate; plan: BudgetVersion[] } {
  const running = settingsOn(plan, today).monthlySalary > 0 && plan.some((v) => v.startsOn < today && v.settings.monthlySalary > 0);
  const startsOn = running ? dayAfter(today) : today;
  const alreadySpent = spentBefore ?? plan.reduce<BudgetVersion | undefined>((a, v) => (a && a.startsOn > v.startsOn ? a : v), undefined)?.alreadySpent ?? 0;
  return { startsOn, plan: [...plan.filter((v) => v.startsOn < startsOn), { startsOn, settings, alreadySpent }] };
}

/** Pocket money that was gone before a first budget, in the month that budget began. It has no entries of its own. */
export function spentBeforeBudget(plan: BudgetVersion[], day: LocalDate): Minor {
  const first = plan.filter((v) => v.settings.monthlySalary > 0).map((v) => v.startsOn).sort()[0];
  // On the 1st there is no earlier part of the month to have spent in.
  return !first || day < first || monthOf(first) !== monthOf(day) || first.endsWith("-01") ? 0 : (versionOn(plan, day)?.alreadySpent ?? 0);
}

/** The spends as they counted on `day`: a category may have changed group since. */
function spendsOn(plan: BudgetVersion[], spends: SpendEntry[], day: LocalDate): SpendEntry[] {
  const seen = spends.map((s) => {
    const then = s.countedBefore?.filter((c) => c.until >= day).sort((a, b) => (a.until < b.until ? -1 : 1))[0];
    return then ? { ...s, countsAgainstPocket: then.counts } : s;
  });
  const gone = spentBeforeBudget(plan, day);
  return gone === 0 ? seen : [...seen, { localDate: monthRange(monthOf(day)).start, amount: gone, countsAgainstPocket: true }];
}

/** The budget as it stood on `day`. Changes made later never reach back into it. */
export function budgetOn(plan: BudgetVersion[], spends: SpendEntry[], day: LocalDate): BudgetResult {
  const b = computeBudget(settingsOn(plan, day), spendsOn(plan, spends, day), day);
  if (b.daysRemaining === 1) return b;
  // Tomorrow may follow a new budget, or a new group for a category.
  const next = dayAfter(day);
  const known = spends.filter((s) => s.localDate <= day);
  return { ...b, tomorrowAllowance: computeBudget(settingsOn(plan, next), spendsOn(plan, known, next), next).dailyAllowance };
}

/** What may still be said to be left today. Once the month's money is gone that is 0, never less. */
export const leftToday = (b: BudgetResult): Minor => (b.poolRemaining <= 0 ? 0 : b.remainingToday);

/** The day this month's pocket money ran out, or null while some is left. */
export function ranOutOn(plan: BudgetVersion[], spends: SpendEntry[], today: LocalDate): LocalDate | null {
  let since: LocalDate | null = null;
  for (let day = monthRange(monthOf(today)).start; day <= today; day = dayAfter(day)) {
    const b = budgetOn(plan, spends, day);
    since = b.health !== "unconfigured" && b.poolRemaining <= 0 ? (since ?? day) : null;
  }
  return since;
}

/** Tomorrow's daily amount under a budget that is saved but hasn't started, or null when none waits or it changes nothing. */
export function waitingBudget(plan: BudgetVersion[], spends: SpendEntry[], today: LocalDate): Minor | null {
  const next = dayAfter(today);
  const now = plan.filter((v) => v.startsOn <= today);
  if (now.length === plan.length) return null;
  const known = spends.filter((s) => s.localDate <= today);
  const daily = budgetOn(plan, known, next).dailyAllowance;
  return daily === budgetOn(now, known, next).dailyAllowance ? null : daily;
}

export function planTimeline(plan: BudgetVersion[], spends: SpendEntry[], today: LocalDate): TimelineDay[] {
  const { start, end } = monthRange(monthOf(today));
  const future = budgetOn(plan, spends, today).tomorrowAllowance;
  const days: TimelineDay[] = [];
  for (let date = start; date <= end; date = dayAfter(date)) {
    if (date > today) { days.push({ date, spent: null, allowance: future }); continue; }
    const b = budgetOn(plan, spends, date);
    days.push({ date, spent: b.spentToday, allowance: b.dailyAllowance, ...(b.health === "unconfigured" ? { noBudget: true as const } : {}) });
  }
  return days;
}

/** What to hold back each month for a cost paid once a year. Rounded up, so twelve parts always cover it. */
export const monthlyShare = (yearly: Minor): Minor => Math.ceil(yearly / 12);

export interface CostStatus {
  /** The last payment this month, or null. */
  paidOn: LocalDate | null;
  billed: Minor;
  /** Still to come this time round. */
  expected: Minor;
  /** When it is due: this time if it isn't paid, otherwise the next. Null without a due day. */
  due: LocalDate | null;
}

/** Where a fixed cost or a changing bill stands, given this month's payments in its category. */
export function costStatus(line: BudgetLine, payments: { localDate: LocalDate; amount: Minor }[], today: LocalDate): CostStatus {
  const billed = payments.reduce((t, p) => t + p.amount, 0);
  const paidOn = payments.reduce<LocalDate | null>((last, p) => (last === null || p.localDate > last ? p.localDate : last), null);
  const yearly = line.yearly !== undefined;
  const month = Number(today.slice(5, 7));
  const expected = yearly && line.dueMonth !== undefined && line.dueMonth !== month ? 0 : Math.max(0, (line.yearly ?? line.amount) - billed);
  if (line.dueDay === undefined || (yearly && line.dueMonth === undefined)) return { paidOn, billed, expected, due: null };

  // Counted from a January, which has 31 days, so the due day survives short months.
  const january = `${today.slice(0, 4)}-01-${String(line.dueDay).padStart(2, "0")}`;
  const at = yearly ? line.dueMonth! - 1 : month - 1;
  const passed = yearly ? line.dueMonth! < month || (line.dueMonth === month && billed > 0) : billed > 0;
  return { paidOn, billed, expected, due: addMonthsClamped(january, at + (passed ? (yearly ? 12 : 1) : 0)) };
}
