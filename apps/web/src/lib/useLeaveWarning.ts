import { useEffect } from "react";
import { hasNoteDrafts } from "./noteDrafts";

const waiting = new Set<object>();
/** Whether anything anywhere isn't saved yet. */
export const anyUnsaved = () => waiting.size > 0 || hasNoteDrafts();

/** The browser asks before closing or reloading the page while something isn't saved, and so does leaving the demo. */
export function useLeaveWarning(on: boolean): void {
  useEffect(() => {
    if (!on) return;
    const me = {}, ask = (e: BeforeUnloadEvent) => e.preventDefault();
    waiting.add(me);
    window.addEventListener("beforeunload", ask);
    return () => { waiting.delete(me); window.removeEventListener("beforeunload", ask); };
  }, [on]);
}
