import { useUpdateTask, type Task, type TaskPatch } from "@financetask/api";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useLeaveWarning } from "./useLeaveWarning";

const PAUSE = 700;
type Edits = Record<string, TaskPatch>;
interface TaskEdits {
  /** Saves by itself after a pause in typing. */
  edit: (id: string, patch: TaskPatch) => void;
  /** Saves what is waiting now, for example because the panel closes. */
  flush: () => void;
  /** The task with the changes that haven't reached the server yet. */
  shown: (t: Task) => Task;
  state: (id: string) => "saving" | "saved" | "failed" | null;
  failed: boolean;
}
const Context = createContext<TaskEdits>({ edit: () => {}, flush: () => {}, shown: (t) => t, state: () => null, failed: false });
export const useTaskEdits = () => useContext(Context);

/** Task edits save themselves. They live above the pages, so one that fails is kept and can be tried again anywhere. */
export function TaskEditsProvider({ children }: { children: ReactNode }) {
  const { mutateAsync } = useUpdateTask();
  const [edits, setEdits] = useState<Edits>({});
  const [states, setStates] = useState<Record<string, "saving" | "saved" | "failed">>({});
  const latest = useRef<Edits>({});
  const busy = useRef(new Set<string>());
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const put = useCallback((next: Edits) => { latest.current = next; setEdits(next); }, []);
  const save = useCallback(async (id: string) => {
    // One at a time per task, so an older answer can't come after a newer one.
    if (busy.current.has(id)) return;
    busy.current.add(id);
    try {
      while (latest.current[id]) {
        const sent = latest.current[id];
        await mutateAsync({ id, patch: sent });
        const left = Object.fromEntries(Object.entries(latest.current[id] ?? {}).filter(([k, v]) => sent[k as keyof TaskPatch] !== v));
        const next = { ...latest.current, [id]: left };
        if (Object.keys(left).length === 0) delete next[id];
        put(next);
      }
      setStates((s) => ({ ...s, [id]: "saved" }));
    } catch {
      setStates((s) => ({ ...s, [id]: "failed" }));
    } finally { busy.current.delete(id); }
  }, [mutateAsync, put]);
  const flush = useCallback(() => {
    clearTimeout(timer.current);
    for (const id of Object.keys(latest.current)) { setStates((s) => ({ ...s, [id]: "saving" })); void save(id); }
  }, [save]);
  const edit = useCallback((id: string, patch: TaskPatch) => {
    put({ ...latest.current, [id]: { ...latest.current[id], ...patch } });
    setStates((s) => ({ ...s, [id]: "saving" }));
    clearTimeout(timer.current);
    timer.current = setTimeout(flush, PAUSE);
  }, [flush, put]);
  useEffect(() => () => clearTimeout(timer.current), []);

  const waiting = Object.keys(edits);
  useLeaveWarning(waiting.length > 0);
  const failed = waiting.some((id) => states[id] === "failed");
  const value = useMemo(() => ({ edit, flush, failed, shown: (t: Task) => (edits[t.id] ? ({ ...t, ...edits[t.id] } as Task) : t), state: (id: string) => states[id] ?? null }), [edit, flush, failed, edits, states]);
  return <Context.Provider value={value}>{children}</Context.Provider>;
}
