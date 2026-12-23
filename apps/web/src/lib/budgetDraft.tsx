import { createContext, useContext, useState, type ReactNode } from "react";
import type { Form } from "./budgetForm";
import { useLeaveWarning } from "./useLeaveWarning";

const Context = createContext<[Form | null, (form: Form | null) => void]>([null, () => {}]);
/** Budget edits not saved yet. They outlive the Settings page, and end with the session. */
export const useBudgetDraft = () => useContext(Context);

export function BudgetDraftProvider({ children }: { children: ReactNode }) {
  const state = useState<Form | null>(null);
  useLeaveWarning(state[0] !== null);
  return <Context.Provider value={state}>{children}</Context.Provider>;
}
