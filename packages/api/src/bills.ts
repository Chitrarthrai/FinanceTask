import { billsAhead, settingsOn, type Bill } from "@financetask/core";
import { lineCategory, type Category, type Transaction } from "./mappers";
import type { BudgetData } from "./hooks";
import type { Repeat } from "./queries/recurring";

/** What is still to be paid in the next month, for Home on both apps. */
export function billsOf(b: BudgetData, transactions: Transaction[], categories: Category[], repeats: Repeat[]): Bill[] {
  const { fixed, variable } = settingsOn(b.plan, b.today);
  const filed = [...fixed, ...variable].map((line) => lineCategory(line, categories)?.id ?? null);
  const costs = [...fixed.map((line) => ({ line, estimate: false })), ...variable.map((line) => ({ line, estimate: true }))].map((c, i) => {
    const id = filed[i];
    // Two costs in one category can't tell whose payment it was.
    const own = id !== null && filed.filter((x) => x === id).length === 1;
    return { ...c, categoryId: id, payments: own ? transactions.filter((t) => t.categoryId === id && t.type === "expense" && t.reviewStatus === "approved" && t.localDate <= b.today) : null };
  });
  return billsAhead(costs, repeats.flatMap((r) => (r.active && r.type === "expense" && r.frequency !== "none" ? [{ ...r, frequency: r.frequency }] : [])), b.today);
}
