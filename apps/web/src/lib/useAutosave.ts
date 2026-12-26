import { errorText } from "@financetask/core";
import { useCallback, useEffect, useRef, useState } from "react";

const PAUSE = 800, AGAIN = 15_000;
export interface SaveState { at: "idle" | "waiting" | "saved" | "failed"; /** When it was saved. */ time?: string; why?: string }

/**
 * Saves shortly after the last change, and when the editor goes away. What couldn't be saved is tried again every
 * 15 seconds and when the internet is back. `save` and `remember` must not change between renders.
 */
export function useAutosave<T>({ start, kept, save, remember }: {
  start: T;
  /** Not saved the last time this was open. */
  kept: T | undefined;
  save: (value: T) => Promise<unknown>;
  /** Keeps what isn't saved yet; `undefined` once it is. */
  remember: (value: T | undefined) => void;
}) {
  const [value, setValue] = useState(kept ?? start);
  const [state, setState] = useState<SaveState>({ at: kept === undefined ? "idle" : "waiting" });
  const draft = useRef<{ value: T } | null>(kept === undefined ? null : { value: kept });
  const running = useRef<Promise<boolean> | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  /** Resolves to whether everything is saved. */
  const flush = useCallback((): Promise<boolean> => {
    clearTimeout(timer.current);
    if (running.current) return running.current;
    if (!draft.current) return Promise.resolve(true);
    const run = async () => {
      try {
        while (draft.current) {
          const now: { value: T } = draft.current;
          await save(now.value);
          // Typed on meanwhile: that is saved next.
          if (draft.current === now) { draft.current = null; remember(undefined); }
        }
        setState({ at: "saved", time: new Date().toISOString() });
        return true;
      } catch (e) { setState({ at: "failed", why: errorText(e, "") }); return false; } finally { running.current = null; }
    };
    return (running.current = run());
  }, [save, remember]);

  const change = (next: T) => {
    setValue(next);
    draft.current = { value: next };
    remember(next);
    setState({ at: "waiting" });
    clearTimeout(timer.current);
    timer.current = setTimeout(() => void flush(), PAUSE);
  };
  /** Forgets what isn't saved. */
  const drop = () => { clearTimeout(timer.current); draft.current = null; remember(undefined); };

  // Left over from last time, or still on its way from there: either way, saving it once more settles it.
  useEffect(() => { if (draft.current) void flush(); }, [flush]);
  useEffect(() => () => { clearTimeout(timer.current); if (draft.current) void flush(); }, [flush]);
  const failed = state.at === "failed";
  useEffect(() => {
    if (!failed) return;
    const again = () => void flush(), t = setInterval(again, AGAIN);
    window.addEventListener("online", again);
    return () => { clearInterval(t); window.removeEventListener("online", again); };
  }, [failed, flush]);
  return { value, state, change, drop, flush, retry: () => { setState({ at: "waiting" }); void flush(); } };
}
