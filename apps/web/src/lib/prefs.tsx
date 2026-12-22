import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { timeOfDay } from "@financetask/core";

export const THEMES = ["system", "light", "dark", "money"] as const;
export const ACCENTS = ["ai", "matcha", "fuji", "sakura"] as const;
export const VISUALS = ["full", "lite", "off"] as const;
/** Alternate shows a different one each day. */
export const HEROES = ["orb", "galaxy", "alternate"] as const;
export interface Prefs {
  hero: (typeof HEROES)[number];
  theme: (typeof THEMES)[number];
  accent: (typeof ACCENTS)[number];
  visuals: (typeof VISUALS)[number];
  privacy: boolean;
}
const DEFAULTS: Prefs = { hero: "orb", theme: "system", accent: "ai", visuals: "full", privacy: false };
const KEY = "financetask.prefs";

export const reducedMotion = () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;

function load(): Prefs {
  try {
    const p = JSON.parse(localStorage.getItem(KEY) ?? "{}") as Partial<Prefs>;
    return {
      hero: HEROES.find((h) => h === p.hero) ?? DEFAULTS.hero,
      theme: THEMES.find((t) => t === p.theme) ?? DEFAULTS.theme,
      accent: ACCENTS.find((a) => a === p.accent) ?? DEFAULTS.accent,
      visuals: VISUALS.find((v) => v === p.visuals) ?? DEFAULTS.visuals,
      privacy: p.privacy === true,
    };
  } catch {
    return DEFAULTS; // blocked or corrupt storage: these are only display choices
  }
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
      root.classList.toggle("dark", prefs.theme === "dark" || prefs.theme === "money" || (prefs.theme === "system" && system.matches));
      root.dataset.accent = prefs.accent;
      root.dataset.visuals = prefs.visuals;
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
