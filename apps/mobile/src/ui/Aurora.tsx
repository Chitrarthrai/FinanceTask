import { timeOfDay, type Mood } from "@financetask/core";
import tokens from "@financetask/ui-tokens/tokens.json";
import { useSyncExternalStore } from "react";
import { StyleSheet, View } from "react-native";
import Svg, { Defs, RadialGradient, Rect, Stop } from "react-native-svg";
import { useScheme } from "./theme";

const MOODS: Record<Mood, string[]> = {
  calm: ["#1f4e79", "#3d7a6b", "#86b6db"], streak: ["#3d7a6b", "#9dc88a", "#ebaab7"], warm: ["#e3a83a", "#c68a12", "#8b7bb5"],
  over: ["#c8553d", "#a93a22", "#5b4b8a"], exhausted: ["#5b4b8a", "#e3b45c", "#3a2328"],
};
let mood: Mood | null = null;
const listeners = new Set<() => void>();
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };
/** For the Money theme: how today is going. Null goes back to the time of day. */
export function setMood(to: Mood | null): void {
  if (mood === to) return;
  mood = to;
  listeners.forEach((l) => l());
}

/** Still on phones: a moving full-screen layer costs battery. */
export function Aurora() {
  const now = useSyncExternalStore(subscribe, () => mood);
  const colors = now ? MOODS[now] : tokens.aurora[timeOfDay(new Date().getHours())];
  const opacity = useScheme() === "dark" ? (now ? 0.6 : 0.5) : 0.4;
  const spots = [["18%", "12%", "55%"], ["95%", "28%", "60%"], ["45%", "100%", "60%"]];
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none" importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
      <Svg width="100%" height="100%">
        <Defs>
          {spots.map(([cx, cy, r], i) => (
            <RadialGradient key={i} id={`a${i}`} cx={cx} cy={cy} r={r}>
              <Stop offset="0" stopColor={colors[i]} stopOpacity={opacity} />
              <Stop offset="1" stopColor={colors[i]} stopOpacity={0} />
            </RadialGradient>
          ))}
        </Defs>
        {spots.map((_, i) => <Rect key={i} width="100%" height="100%" fill={`url(#a${i})`} />)}
      </Svg>
    </View>
  );
}
