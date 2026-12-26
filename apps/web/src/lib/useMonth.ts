import { useBudget, useCategories, useTransactions } from "@financetask/api";
import { monthRange } from "@financetask/core";
import { useCallback } from "react";
import { useSearchParams } from "react-router-dom";
import { monthIn } from "../ui/MonthNav";

/** The month in the address, with its budget as it stood on its last day, or today. */
export function useMonth() {
  const [params, setParams] = useSearchParams();
  const budget = useBudget();
  const now = budget.data;
  const thisMonth = now?.today.slice(0, 7) ?? new Date().toISOString().slice(0, 7);
  const month = monthIn(params.get("month"), thisMonth), past = month < thisMonth;
  const closed = useBudget(past ? monthRange(month).end : undefined);
  const transactions = useTransactions(month);
  const categories = useCategories();
  const go = useCallback((m: string) => setParams((p) => { const n = new URLSearchParams(p); if (m === thisMonth) n.delete("month"); else n.set("month", m); return n; }), [setParams, thisMonth]);
  const all = [budget, past ? closed : budget, transactions, categories];
  return {
    /** Today's budget. */ now, /** The month's own. */ b: past ? closed.data : now, thisMonth, month, past, transactions, categories, go,
    error: all.find((q) => !q.data && q.isError)?.error ?? null, failed: all.some((q) => !q.data && q.isError),
    retry: () => { for (const q of new Set(all)) if (!q.data) void q.refetch(); },
  };
}
