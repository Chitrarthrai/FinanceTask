import { timeOfDay } from "@financetask/core";
import tokens from "@financetask/ui-tokens/tokens.json";
import { StyleSheet, View } from "react-native";
import Svg, { Defs, RadialGradient, Rect, Stop } from "react-native-svg";
import { useScheme } from "./theme";

/** Still on phones: a moving full-screen layer costs battery. */
export function Aurora() {
  const colors = tokens.aurora[timeOfDay(new Date().getHours())];
  const opacity = useScheme() === "dark" ? 0.5 : 0.4;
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
