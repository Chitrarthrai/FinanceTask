import { createContext, useContext, useState, type Dispatch, type ReactNode, type SetStateAction } from "react";
import type { EditValues } from "../ui/TransactionPanel";
import { useLeaveWarning } from "./useLeaveWarning";

type Drafts = Record<string, EditValues>;
const Context = createContext<[Drafts, Dispatch<SetStateAction<Drafts>>]>([{}, () => {}]);
/** Unsaved edits, by transaction. They outlive the Transactions page, and end with the session. */
export const useRowDrafts = () => useContext(Context);

export function RowDraftsProvider({ children }: { children: ReactNode }) {
  const state = useState<Drafts>({});
  useLeaveWarning(Object.keys(state[0]).length > 0);
  return <Context.Provider value={state}>{children}</Context.Provider>;
}
