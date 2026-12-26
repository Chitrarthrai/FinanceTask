import { createContext, useCallback, useContext, useState, type Dispatch, type ReactNode, type SetStateAction } from "react";
import { useLeaveWarning } from "./useLeaveWarning";

type Entries = Record<string, { value: unknown; unsaved: boolean }>;
const Context = createContext<[Entries, Dispatch<SetStateAction<Entries>>] | null>(null);

/** State of a page that outlives the page, and ends with the session. While any of it is unsaved, leaving asks first. */
export function KeptProvider({ children }: { children: ReactNode }) {
  const state = useState<Entries>({});
  useLeaveWarning(Object.values(state[0]).some((e) => e.unsaved));
  return <Context.Provider value={state}>{children}</Context.Provider>;
}

/** `useState` under a name, kept by the provider. `unsaved` and `start` must not change between renders. */
export function useKept<T>(key: string, start: T, unsaved: (value: T) => boolean): [T, Dispatch<SetStateAction<T>>] {
  const shared = useContext(Context);
  const own = useState<Entries>({});
  const [entries, setEntries] = shared ?? own;
  const value = (entries[key]?.value ?? start) as T;
  useLeaveWarning(unsaved(value));
  const set = useCallback((next: SetStateAction<T>) => setEntries((all) => {
    const was = (all[key]?.value ?? start) as T, now = typeof next === "function" ? (next as (v: T) => T)(was) : next;
    return { ...all, [key]: { value: now, unsaved: unsaved(now) } };
  }), [setEntries, key, start, unsaved]);
  return [value, set];
}
export const NONE: Record<string, never> = {};
export const any = (v: object | string) => (typeof v === "string" ? v.trim() !== "" : Object.keys(v).length > 0);
