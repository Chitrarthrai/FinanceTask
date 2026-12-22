import { cssVariables } from "@financetask/ui-tokens/nativewind";
import { paletteSlot } from "@financetask/core";
import { useEffect, useState } from "react";
import { AccessibilityInfo, useColorScheme } from "react-native";

export const useScheme = () => (useColorScheme() === "dark" ? "dark" : "light");

/** Token colours as strings, for SVG and native props that don't take class names. */
export function useColor(): (name: string, alpha?: number) => string {
  const variables: Record<string, string> = cssVariables[useScheme() === "dark" ? ".dark" : ":root"];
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
