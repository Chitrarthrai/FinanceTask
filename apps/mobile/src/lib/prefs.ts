import { useSyncExternalStore } from "react";
import { readJson, writeJson } from "./files";

/** Choices for this phone only. */
interface Prefs { privacy: boolean; reminders: boolean; /** What Home shows on top. */ hero: "orb" | "galaxy" }
const FILE = "prefs.json";
let prefs: Prefs | null = null;
const now = (): Prefs => (prefs ??= { privacy: false, reminders: false, hero: "orb", ...readJson<Partial<Prefs>>(FILE) });
const listeners = new Set<() => void>();
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };

export const usePrivacy = () => useSyncExternalStore(subscribe, () => now().privacy);
export const useRemindersOn = () => useSyncExternalStore(subscribe, () => now().reminders);
export const useHero = () => useSyncExternalStore(subscribe, () => now().hero);
export const setHero = (hero: Prefs["hero"]) => change({ hero });
export const setPrivacy = (privacy: boolean) => change({ privacy });
export const setRemindersOn = (reminders: boolean) => change({ reminders });
function change(next: Partial<Prefs>): void {
  prefs = { ...now(), ...next };
  try { writeJson(FILE, prefs); } catch { /* it still holds until the app closes */ }
  listeners.forEach((l) => l());
}

/** Covers every amount in a text; everything else stays readable. */
export const hideAmounts = (text: string) => text.replace(/([A-Z]{0,2}[₹$€£¥])\s?\d[\d,]*(\.\d+)?/g, "$1••••");
