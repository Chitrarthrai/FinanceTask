import { amountAdvice, fromMinor, parseAmount, type BudgetLine, type BudgetSettings } from "@financetask/core";

export interface Line {
  key: string;
  name: string;
  amount: string;
  /** What is saved now; missing on a cost that was only just added. */
  was?: BudgetLine;
  /** Crossed out, and gone once the budget is saved. */
  removed?: boolean;
}
export interface Form { salary: string; fixed: Line[]; variable: Line[]; mode: "percent" | "amount"; savings: string; emergency: string }
export type CostKind = "fixed" | "variable";

export const plain = (m: number) => (m === 0 ? "" : String(fromMinor(m)));
const toLines = (kind: CostKind, ls: BudgetLine[]): Line[] => ls.map((l, i) => ({ key: `${kind}-${i}`, name: l.name, amount: plain(l.amount), was: l }));
export const toForm = (s: BudgetSettings): Form => ({
  salary: plain(s.monthlySalary),
  fixed: toLines("fixed", s.fixed),
  variable: toLines("variable", s.variable),
  mode: s.savings.mode,
  savings: s.savings.mode === "percent" ? String(s.savings.value) : plain(s.savings.value),
  emergency: plain(s.emergencyFund),
});

/** Empty means 0; throws with the field's name when it isn't an amount. */
export function amountOf(text: string, field: string): number {
  if (/^0*\.?0*$/.test(text.trim())) return 0;
  const amount = parseAmount(text);
  if (amount === null) { const why = amountAdvice(text); throw new Error(`${field}: ${why[0].toLowerCase()}${why.slice(1)}`); }
  return amount;
}

function savingsOf(f: Form): BudgetSettings["savings"] {
  if (f.mode === "amount") return { mode: "amount", value: amountOf(f.savings, "Savings") };
  const value = f.savings.trim() === "" ? 0 : Number(f.savings);
  if (!(value >= 0 && value <= 100)) throw new Error("Savings: enter a percentage from 0 to 100");
  return { mode: "percent", value };
}

export function parseBudget(f: Form): BudgetSettings {
  const lines = (ls: Line[]) =>
    ls.filter((l) => !l.removed && (l.name.trim() || l.amount.trim())).map((l) => {
      if (!l.name.trim()) throw new Error("Give every cost a name");
      return { name: l.name.trim(), amount: amountOf(l.amount, l.name.trim()) };
    });
  return {
    monthlySalary: amountOf(f.salary, "Salary"),
    fixed: lines(f.fixed),
    variable: lines(f.variable),
    savings: savingsOf(f),
    emergencyFund: amountOf(f.emergency, "Emergency fund"),
  };
}

/** Text that can't be read yet counts as different from what is saved. */
const differs = (read: () => boolean) => { try { return read(); } catch { return true; } };

export const lineChanged = (l: Line) => (l.was ? !!l.removed || l.name.trim() !== l.was.name || differs(() => amountOf(l.amount, l.name) !== l.was!.amount) : !l.removed);

export function changesIn(f: Form, saved: BudgetSettings) {
  const salary = differs(() => amountOf(f.salary, "") !== saved.monthlySalary);
  const emergency = differs(() => amountOf(f.emergency, "") !== saved.emergencyFund);
  const savings = differs(() => { const s = savingsOf(f); return s.mode !== saved.savings.mode || s.value !== saved.savings.value; });
  const fixed = f.fixed.filter(lineChanged).length;
  const variable = f.variable.filter(lineChanged).length;
  return { salary, savings, emergency, fixed, variable, total: Number(salary) + Number(savings) + Number(emergency) + fixed + variable };
}
