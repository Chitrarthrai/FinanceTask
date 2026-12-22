import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";

export const THEMES = ["system", "light", "dark"] as const;
export const ACCENTS = ["ai", "matcha", "fuji", "sakura"] as const;
export interface Prefs {
  theme: (typeof THEMES)[number];
  accent: (typeof ACCENTS)[number];
  privacy: boolean;
}
const DEFAULTS: Prefs = { theme: "system", accent: "ai", privacy: false };
const KEY = "financetask.prefs";

function load(): Prefs {
  try {
    const p = JSON.parse(localStorage.getItem(KEY) ?? "{}") as Partial<Prefs>;
    return {
      theme: THEMES.find((t) => t === p.theme) ?? DEFAULTS.theme,
      accent: ACCENTS.find((a) => a === p.accent) ?? DEFAULTS.accent,
      privacy: p.privacy === true,
    };
  } catch {
    return DEFAULTS; // blocked or corrupt storage: these are only display choices
  }
}

export function timeOfDay(hour: number): "dawn" | "day" | "dusk" | "night" {
  if (hour >= 5 && hour < 9) return "dawn";
  if (hour >= 9 && hour < 17) return "day";
  if (hour >= 17 && hour < 21) return "dusk";
  return "night";
}

const Context = createContext<[Prefs, (change: Partial<Prefs>) => void]>([DEFAULTS, () => {}]);
export const usePrefs = () => useContext(Context);

/** Device-only display choices, applied to <html>. */
export function PrefsProvider({ children }: { children: ReactNode }) {
  const [prefs, setPrefs] = useState(load);

  useEffect(() => {
    const root = document.documentElement;
    const system = window.matchMedia("(prefers-color-scheme: dark)");
    const apply = () => {
      root.classList.toggle("dark", prefs.theme === "dark" || (prefs.theme === "system" && system.matches));
      root.dataset.accent = prefs.accent;
      root.dataset.privacy = prefs.privacy ? "on" : "off";
      root.dataset.tod = timeOfDay(new Date().getHours());
    };
    apply();
    system.addEventListener("change", apply);
    const timer = setInterval(apply, 60_000);
    try {
      localStorage.setItem(KEY, JSON.stringify(prefs));
    } catch {
      // storage blocked: the choice lasts until reload
    }
    return () => {
      system.removeEventListener("change", apply);
      clearInterval(timer);
    };
  }, [prefs]);

  const value = useMemo<[Prefs, (c: Partial<Prefs>) => void]>(
    () => [prefs, (change) => setPrefs((p) => ({ ...p, ...change }))],
    [prefs],
  );
  return <Context.Provider value={value}>{children}</Context.Provider>;
}
