import type { BudgetLine, BudgetSettings } from "./budget";
import { amountAdvice, fromMinor, parseAmount } from "./money";
import { monthlyShare } from "./plan";

export interface CostLine {
  key: string;
  name: string;
  /** The whole amount of a yearly cost; otherwise what it costs each month. */
  amount: string;
  yearly?: boolean;
  day?: number;
  month?: number;
  /** What is saved now; missing on a cost that was only just added. */
  was?: BudgetLine;
  /** Crossed out, and gone once the budget is saved. */
  removed?: boolean;
}
export interface BudgetForm { salary: string; /** Day of the month the salary arrives. */ payday?: number; fixed: CostLine[]; variable: CostLine[]; mode: "percent" | "amount"; savings: string; emergency: string }
export type CostKind = "fixed" | "variable";

export const amountText = (m: number) => (m === 0 ? "" : String(fromMinor(m)));
const toLines = (kind: CostKind, ls: BudgetLine[]): CostLine[] => ls.map((l, i) => ({ key: `${kind}-${i}`, name: l.name, amount: amountText(l.yearly ?? l.amount), yearly: l.yearly !== undefined, day: l.dueDay, month: l.dueMonth, was: l }));
export const toForm = (s: BudgetSettings): BudgetForm => ({
  salary: amountText(s.monthlySalary),
  payday: s.salaryDay,
  fixed: toLines("fixed", s.fixed),
  variable: toLines("variable", s.variable),
  mode: s.savings.mode,
  savings: s.savings.mode === "percent" ? String(s.savings.value) : amountText(s.savings.value),
  emergency: amountText(s.emergencyFund),
});

/** Empty means 0; throws with the field's name when it isn't an amount. */
export function amountOf(text: string, field: string): number {
  if (/^0*\.?0*$/.test(text.trim())) return 0;
  const amount = parseAmount(text);
  if (amount === null) { const why = amountAdvice(text); throw new Error(`${field}: ${why[0].toLowerCase()}${why.slice(1)}`); }
  return amount;
}

function savingsOf(f: BudgetForm): BudgetSettings["savings"] {
  if (f.mode === "amount") return { mode: "amount", value: amountOf(f.savings, "Savings") };
  const value = f.savings.trim() === "" ? 0 : Number(f.savings);
  if (!(value >= 0 && value <= 100)) throw new Error("Savings: enter a percentage from 0 to 100");
  return { mode: "percent", value };
}

export function parseBudget(f: BudgetForm): BudgetSettings {
  const lines = (ls: CostLine[]) =>
    ls.filter((l) => !l.removed && (l.name.trim() || l.amount.trim())).map((l) => {
      if (!l.name.trim()) throw new Error("Give every cost a name");
      const amount = amountOf(l.amount, l.name.trim());
      return {
        name: l.name.trim(),
        amount: l.yearly ? monthlyShare(amount) : amount,
        ...(l.yearly && { yearly: amount }),
        ...(l.day && { dueDay: l.day }),
        ...(l.yearly && l.month && { dueMonth: l.month }),
        ...(l.was?.categoryId && { categoryId: l.was.categoryId }),
      };
    });
  return {
    monthlySalary: amountOf(f.salary, "Salary"),
    fixed: lines(f.fixed),
    variable: lines(f.variable),
    savings: savingsOf(f),
    emergencyFund: amountOf(f.emergency, "Emergency fund"),
    salaryDay: f.payday ?? 1,
  };
}

/** Text that can't be read yet counts as different from what is saved. */
const differs = (read: () => boolean) => { try { return read(); } catch { return true; } };

export const lineChanged = (l: CostLine) => (l.was ? !!l.removed || l.name.trim() !== l.was.name || differs(() => amountOf(l.amount, l.name) !== (l.was!.yearly ?? l.was!.amount)) || !!l.yearly !== (l.was.yearly !== undefined) || l.day !== l.was.dueDay || (!!l.yearly && l.month !== l.was.dueMonth) : !l.removed);

export function changesIn(f: BudgetForm, saved: BudgetSettings) {
  const salary = differs(() => amountOf(f.salary, "") !== saved.monthlySalary);
  const payday = (f.payday ?? 1) !== (saved.salaryDay ?? 1);
  const emergency = differs(() => amountOf(f.emergency, "") !== saved.emergencyFund);
  const savings = differs(() => { const s = savingsOf(f); return s.mode !== saved.savings.mode || s.value !== saved.savings.value; });
  const fixed = f.fixed.filter(lineChanged).length;
  const variable = f.variable.filter(lineChanged).length;
  return { salary, payday, savings, emergency, fixed, variable, total: Number(salary) + Number(payday) + Number(savings) + Number(emergency) + fixed + variable };
}

/** Payments are found by the cost's name, so two costs can't share one. Two that were already saved with one name stay as they are. */
export function costNameTaken(form: BudgetForm, line: Pick<CostLine, "key" | "name" | "was">): boolean {
  const small = (s?: string) => s?.trim().toLowerCase();
  const name = small(line.name);
  return [...form.fixed, ...form.variable].some((l) => l.key !== line.key && !l.removed && small(l.name) === name && !(small(line.was?.name) === name && small(l.was?.name) === name));
}
