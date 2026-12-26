import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import { UndoToast } from "../ui/UndoToast";
import { useKeys } from "./useKeys";

export interface Undoable { title: string; amount?: string; detail: string; /** Takes it back. A failure keeps the message, with "Try again". */ run: () => Promise<void> }
interface Undo { offer: (item: Undoable) => void; open: boolean }
const Context = createContext<Undo>({ offer: () => {}, open: false });
export const useUndo = () => useContext(Context);

/** The one Undo message. It sits above the pages, so going to another one doesn't end it. */
export function UndoProvider({ children }: { children: ReactNode }) {
  const [item, setItem] = useState<(Undoable & { n: number }) | null>(null);
  const [at, setAt] = useState<"idle" | "busy" | "failed">("idle");
  const offer = useCallback((next: Undoable) => { setAt("idle"); setItem((was) => ({ ...next, n: (was?.n ?? 0) + 1 })); }, []);
  const undo = async () => {
    if (!item || at === "busy") return;
    setAt("busy");
    try {
      await item.run();
      // Something newer may have taken its place meanwhile.
      setItem((now) => (now === item ? null : now));
      setAt("idle");
    } catch { setAt("failed"); }
  };
  useKeys({ z: item ? () => void undo() : undefined });
  const open = item !== null;
  const value = useMemo(() => ({ offer, open }), [offer, open]);
  return (
    <Context.Provider value={value}>
      {children}
      {item && <UndoToast key={item.n} title={item.title} amount={item.amount} detail={item.detail} pending={at === "busy"} failed={at === "failed"} onUndo={() => void undo()} onEnd={() => setItem(null)} />}
    </Context.Provider>
  );
}
