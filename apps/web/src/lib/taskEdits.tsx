import { useCreateTask, useUpdateTask, type Task, type TaskPatch } from "@financetask/api";
import type { TaskInput } from "@financetask/core";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useLeaveWarning } from "./useLeaveWarning";

const PAUSE = 700;
type Edits = Record<string, TaskPatch>;
type Adding = { id: string; input: TaskInput; failed: boolean };
interface TaskEdits {
  /** Saves by itself after a pause in typing. */
  edit: (id: string, patch: TaskPatch) => void;
  /** Adds a task without waiting for the answer, so the form is free for the next one. */
  add: (input: TaskInput) => string;
  /** New tasks the server hasn't confirmed yet. */
  adding: Adding[];
  /** New tasks that were given up on. */
  dropped: string[];
  /** Saves what is waiting now, for example because the panel closes. */
  flush: () => void;
  /** Gives up on what couldn't be saved. */
  discard: () => void;
  /** The task with the changes that haven't reached the server yet. */
  shown: (t: Task) => Task;
  state: (id: string) => "saving" | "saved" | "failed" | null;
  failed: boolean;
}
const Context = createContext<TaskEdits>({ edit: () => {}, add: () => "", adding: [], dropped: [], flush: () => {}, discard: () => {}, shown: (t) => t, state: () => null, failed: false });
export const useTaskEdits = () => useContext(Context);

/** Without internet the request would only hang for a while. */
const needInternet = () => { if (!navigator.onLine) throw new Error("Failed to fetch"); };

/** Task edits and new tasks save themselves. They live above the pages, so one that fails is kept and can be tried again anywhere. */
export function TaskEditsProvider({ children }: { children: ReactNode }) {
  const { mutateAsync } = useUpdateTask();
  const { mutateAsync: create } = useCreateTask();
  const [edits, setEdits] = useState<Edits>({});
  const [adding, setAdding] = useState<Adding[]>([]);
  const [dropped, setDropped] = useState<string[]>([]);
  const [states, setStates] = useState<Record<string, "saving" | "saved" | "failed">>({});
  const latest = useRef<Edits>({});
  const adds = useRef<Adding[]>([]);
  const busy = useRef(new Set<string>());
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const put = useCallback((next: Edits) => { latest.current = next; setEdits(next); }, []);
  const putAdds = useCallback((next: Adding[]) => { adds.current = next; setAdding(next); }, []);
  const save = useCallback(async (id: string) => {
    // One at a time per task, so an older answer can't come after a newer one.
    if (busy.current.has(id)) return;
    busy.current.add(id);
    try {
      while (latest.current[id]) {
        const sent = latest.current[id];
        needInternet();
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
  const send = useCallback(async (id: string) => {
    const item = adds.current.find((a) => a.id === id);
    if (!item || busy.current.has(id)) return;
    const mark = (failed: boolean) => putAdds(adds.current.map((a) => (a.id === id ? { ...a, failed } : a)));
    busy.current.add(id);
    mark(false);
    try {
      needInternet();
      // The same id on every try, so an answer that got lost can't leave two copies.
      await create({ id, input: item.input });
      putAdds(adds.current.filter((a) => a.id !== id));
    } catch { mark(true); } finally { busy.current.delete(id); }
  }, [create, putAdds]);
  const flush = useCallback(() => {
    clearTimeout(timer.current);
    for (const id of Object.keys(latest.current)) { setStates((s) => ({ ...s, [id]: "saving" })); void save(id); }
    for (const a of adds.current) if (a.failed) void send(a.id);
  }, [save, send]);
  const edit = useCallback((id: string, patch: TaskPatch) => {
    put({ ...latest.current, [id]: { ...latest.current[id], ...patch } });
    setStates((s) => ({ ...s, [id]: "saving" }));
    clearTimeout(timer.current);
    timer.current = setTimeout(flush, PAUSE);
  }, [flush, put]);
  const add = useCallback((input: TaskInput) => {
    const id = crypto.randomUUID();
    putAdds([...adds.current, { id, input, failed: false }]);
    void send(id);
    return id;
  }, [putAdds, send]);
  const discard = useCallback(() => {
    put({});
    const gone = adds.current.filter((a) => a.failed).map((a) => a.id);
    setDropped((d) => [...d, ...gone]);
    putAdds(adds.current.filter((a) => !a.failed));
    setStates({});
  }, [put, putAdds]);
  useEffect(() => () => clearTimeout(timer.current), []);
  useEffect(() => {
    window.addEventListener("online", flush);
    return () => window.removeEventListener("online", flush);
  }, [flush]);

  const waiting = Object.keys(edits);
  useLeaveWarning(waiting.length + adding.length > 0);
  const failed = waiting.some((id) => states[id] === "failed");
  const value = useMemo(() => ({ edit, add, adding, dropped, flush, discard, failed, shown: (t: Task) => (edits[t.id] ? ({ ...t, ...edits[t.id] } as Task) : t), state: (id: string) => states[id] ?? null }), [edit, add, adding, dropped, flush, discard, failed, edits, states]);
  return <Context.Provider value={value}>{children}</Context.Provider>;
}
