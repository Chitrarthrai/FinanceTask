import { useSyncExternalStore } from "react";
import { readJson, writeJson } from "./files";

export const THEMES = ["system", "light", "dark", "money"] as const;
export const ACCENTS = ["ai", "matcha", "fuji", "sakura"] as const;
export type Theme = (typeof THEMES)[number];
export type Accent = (typeof ACCENTS)[number];
/** Choices for this phone only. */
interface Prefs { privacy: boolean; reminders: boolean; /** What Home shows on top. */ hero: "orb" | "galaxy"; theme: Theme; accent: Accent }
const FILE = "prefs.json";
let prefs: Prefs | null = null;
const now = (): Prefs => (prefs ??= { privacy: false, reminders: false, hero: "orb", theme: "system", accent: "ai", ...readJson<Partial<Prefs>>(FILE) });
const listeners = new Set<() => void>();
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };

export const usePrivacy = () => useSyncExternalStore(subscribe, () => now().privacy);
export const useRemindersOn = () => useSyncExternalStore(subscribe, () => now().reminders);
export const useHero = () => useSyncExternalStore(subscribe, () => now().hero);
export const setHero = (hero: Prefs["hero"]) => change({ hero });
export const useTheme = () => useSyncExternalStore(subscribe, () => now().theme);
export const useAccent = () => useSyncExternalStore(subscribe, () => now().accent);
export const setAccent = (accent: Accent) => change({ accent });
export const theme = () => now().theme;
export const setTheme = (to: Theme) => change({ theme: to });
export const setPrivacy = (privacy: boolean) => change({ privacy });
export const setRemindersOn = (reminders: boolean) => change({ reminders });
function change(next: Partial<Prefs>): void {
  prefs = { ...now(), ...next };
  listeners.forEach((l) => l());
  try { writeJson(FILE, prefs); } catch { /* it still holds until the app closes */ }
}

/** Covers every amount in a text; everything else stays readable. */
export const hideAmounts = (text: string) => text.replace(/([A-Z]{0,2}[₹$€£¥])\s?\d[\d,]*(\.\d+)?/g, "$1••••");
