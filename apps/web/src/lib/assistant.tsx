import { createContext, lazy, Suspense, useCallback, useContext, useMemo, useState, type ReactNode } from "react";

/** Off until the server function has its key: nothing on screen offers what can't answer. */
export const aiOn = () => import.meta.env.VITE_AI === "1";

const Panel = lazy(() => import("../ui/AssistantPanel").then((m) => ({ default: m.AssistantPanel })));
const Context = createContext<{ ask: (text?: string) => void }>({ ask: () => {} });
export const useAskAssistant = () => useContext(Context).ask;

/** The assistant lies over whatever page is open. The conversation lasts until the page is reloaded or the account signs out. */
export function AssistantProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const [used, setUsed] = useState(false);
  const [first, setFirst] = useState<{ text: string; n: number } | null>(null);
  const ask = useCallback((text?: string) => { setUsed(true); setOpen(true); if (text) setFirst((f) => ({ text, n: (f?.n ?? 0) + 1 })); }, []);
  const value = useMemo(() => ({ ask }), [ask]);
  return (
    <Context.Provider value={value}>
      {children}
      {aiOn() && used && <Suspense fallback={null}><Panel open={open} first={first} onClose={() => setOpen(false)} /></Suspense>}
    </Context.Provider>
  );
}
