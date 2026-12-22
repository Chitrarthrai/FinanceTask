import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import type { Form } from "./budgetForm";

const Context = createContext<[Form | null, (form: Form | null) => void]>([null, () => {}]);
/** Budget edits not saved yet. They outlive the Settings page, and end with the session. */
export const useBudgetDraft = () => useContext(Context);

export function BudgetDraftProvider({ children }: { children: ReactNode }) {
  const state = useState<Form | null>(null);
  const waiting = state[0] !== null;
  useEffect(() => {
    if (!waiting) return;
    const ask = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", ask);
    return () => window.removeEventListener("beforeunload", ask);
  }, [waiting]);
  return <Context.Provider value={state}>{children}</Context.Provider>;
}
