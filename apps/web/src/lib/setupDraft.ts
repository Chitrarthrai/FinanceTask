import type { Form } from "./budgetForm";

/** Answers given in the budget setup, kept in this browser until it is finished or the person signs out. */
export interface SetupDraft { step: number; form: Form; spent: string }
export const STEP_NAMES = ["Salary", "Fixed costs", "Changing bills", "Set aside", "Already spent"];
const KEY = "financetask.setup";

export const clearSetup = () => localStorage.removeItem(KEY);
export function readSetup(user: string | null): SetupDraft | null {
  try {
    const d = JSON.parse(localStorage.getItem(KEY) ?? "null") as (SetupDraft & { user: string }) | null;
    return d && user !== null && d.user === user && d.form && STEP_NAMES[d.step] ? d : null;
  } catch { return null; }
}
export function writeSetup(user: string | null, d: SetupDraft): void {
  try { if (user) localStorage.setItem(KEY, JSON.stringify({ ...d, user })); } catch { /* full or blocked: it lasts as long as the page */ }
}
