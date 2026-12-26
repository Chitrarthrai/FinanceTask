import { useSyncExternalStore } from "react";
import { readJson, writeJson } from "./files";

/** Choices for this phone only. */
interface Prefs { privacy: boolean }
const FILE = "prefs.json";
let prefs: Prefs | null = null;
const now = (): Prefs => (prefs ??= { privacy: false, ...readJson<Partial<Prefs>>(FILE) });
const listeners = new Set<() => void>();
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };

export const usePrivacy = () => useSyncExternalStore(subscribe, () => now().privacy);
export function setPrivacy(privacy: boolean): void {
  prefs = { ...now(), privacy };
  try { writeJson(FILE, prefs); } catch { /* it still holds until the app closes */ }
  listeners.forEach((l) => l());
}

/** Covers every amount in a text; everything else stays readable. */
export const hideAmounts = (text: string) => text.replace(/([A-Z]{0,2}[₹$€£¥])\s?\d[\d,]*(\.\d+)?/g, "$1••••");
