import type { Minor } from "./money";
import { daysInMonth, daysRemainingInclusive, monthOf, type LocalDate } from "./dates";

export interface BudgetLine {
  name: string;
  /** Per month. For a yearly cost, the share held back each month. */
  amount: Minor;
  /** The whole amount of a cost paid once a year. */
  yearly?: Minor;
  /** 1 to 31; in a shorter month, its last day. */
  dueDay?: number;
  /** 1 to 12, for a yearly cost. */
  dueMonth?: number;
  /** The category its payments are filed under. */
  categoryId?: string;
}
export type Savings = { mode: "percent"; value: number } | { mode: "amount"; value: Minor };
export interface BudgetSettings {
  monthlySalary: Minor;
  fixed: BudgetLine[];
  variable: BudgetLine[];
  savings: Savings;
  emergencyFund: Minor;
  /** Day of the month the salary arrives, 1 to 31. Budgets still run from the 1st. */
  salaryDay?: number;
}
export interface SpendEntry {
  amount: Minor;
  localDate: LocalDate;
  countsAgainstPocket: boolean;
  /** How it counted up to and including `until`, when its category has changed group since. */
  countedBefore?: { until: LocalDate; counts: boolean }[];
}
export type BudgetHealth = "unconfigured" | "healthy" | "at_risk" | "critical";
export interface BudgetResult {
  pool: Minor;
  savings: Minor;
  overCommittedBy: Minor;
  daysRemaining: number;
  spentBeforeToday: Minor;
  spentToday: Minor;
  dailyAllowance: Minor;
  remainingToday: Minor;
  tomorrowAllowance: Minor;
  poolRemaining: Minor;
  emergencyUsed: Minor;
  emergencyRemaining: Minor;
  health: BudgetHealth;
}

const sum = (lines: BudgetLine[]): Minor => lines.reduce((t, l) => t + l.amount, 0);

/** Pure budget engine (PRD 4.1.3). All money in integer minor units. */
export function computeBudget(
  settings: BudgetSettings,
  spends: SpendEntry[],
  today: LocalDate,
): BudgetResult {
  const { monthlySalary, savings: sv, emergencyFund } = settings;
  const savings =
    sv.mode === "percent" ? Math.round((monthlySalary * sv.value) / 100) : sv.value;
  const free = monthlySalary - sum(settings.fixed) - sum(settings.variable) - savings;
  const pool = Math.max(0, free);
  const overCommittedBy = Math.max(0, -free);

  const month = monthOf(today);
  let spentBeforeToday = 0;
  let spentToday = 0;
  for (const s of spends) {
    if (!s.countsAgainstPocket || monthOf(s.localDate) !== month || s.localDate > today) continue;
    if (s.localDate === today) spentToday += s.amount;
    else spentBeforeToday += s.amount;
  }

  const daysRemaining = daysRemainingInclusive(today);
  const dailyAllowance = Math.floor(Math.max(0, pool - spentBeforeToday) / daysRemaining);
  const remainingToday = dailyAllowance - spentToday;
  const poolRemaining = pool - spentBeforeToday - spentToday;
  const tomorrowAllowance =
    daysRemaining > 1 ? Math.floor(Math.max(0, poolRemaining) / (daysRemaining - 1)) : 0;
  const emergencyUsed = Math.min(emergencyFund, Math.max(0, -poolRemaining));
  const emergencyRemaining = emergencyFund - emergencyUsed;

  let health: BudgetHealth;
  if (monthlySalary === 0) health = "unconfigured";
  else if (poolRemaining <= 0) health = "critical"; // also covers pool === 0
  else {
    const dim = daysInMonth(today);
    const elapsedShare = (dim - daysRemaining + 1) / dim;
    health = (spentBeforeToday + spentToday) / pool > elapsedShare + 0.1 ? "at_risk" : "healthy";
  }

  return {
    pool, savings, overCommittedBy, daysRemaining, spentBeforeToday, spentToday,
    dailyAllowance, remainingToday, tomorrowAllowance, poolRemaining,
    emergencyUsed, emergencyRemaining, health,
  };
}
