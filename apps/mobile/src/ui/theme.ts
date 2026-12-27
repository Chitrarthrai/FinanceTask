import { cssVariables } from "@financetask/ui-tokens/nativewind";
import tokens from "@financetask/ui-tokens/tokens.json";
import { paletteSlot } from "@financetask/core";
import { useEffect, useState } from "react";
import { AccessibilityInfo, Appearance, useColorScheme } from "react-native";
import { useAccent, type Accent, type Theme } from "../lib/prefs";

export const useScheme = () => (useColorScheme() === "dark" ? "dark" : "light");

/** The phone's own calendar and keyboard follow it too. Money is a dark theme. */
export const applyTheme = (t: Theme) => Appearance.setColorScheme(t === "system" ? null : t === "light" ? "light" : "dark");

const channels = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(" ");
/** The colours of a theme, with the chosen accent in them. */
const paint = (scheme: "light" | "dark", accent: Accent): Record<string, string> => ({
  ...cssVariables[scheme === "dark" ? ".dark" : ":root"],
  ...Object.fromEntries(Object.entries(tokens.blends[accent][scheme]).map(([k, v]) => [`--color-${k}`, channels(v)])),
});
const PAINTS = Object.fromEntries((["ai", "matcha", "fuji", "sakura"] as const).map((a) => [a, { light: paint("light", a), dark: paint("dark", a) }])) as Record<Accent, Record<"light" | "dark", Record<string, string>>>;
export const useVariables = () => PAINTS[useAccent()][useScheme()];

/** Token colours as strings, for SVG and native props that don't take class names. */
export function useColor(): (name: string, alpha?: number) => string {
  const variables = useVariables();
  return (name, alpha = 1) => `rgba(${variables[`--color-${name}`].split(" ").join(",")},${alpha})`;
}

export function useCategoryColor(): (stored: string | null) => string {
  const color = useColor();
  return (stored) => {
    const slot = paletteSlot(stored);
    return slot === null ? (stored as string) : color(`category-${slot}`);
  };
}

export function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    let live = true;
    void AccessibilityInfo.isReduceMotionEnabled().then((r) => live && setReduced(r));
    const sub = AccessibilityInfo.addEventListener("reduceMotionChanged", setReduced);
    return () => {
      live = false;
      sub.remove();
    };
  }, []);
  return reduced;
}
