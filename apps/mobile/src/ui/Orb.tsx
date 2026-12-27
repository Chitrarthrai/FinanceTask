import type { HeroState } from "@financetask/core";
import { useEffect, useRef } from "react";
import { Animated, Easing, StyleSheet, View } from "react-native";
import Svg, { Circle, Defs, Ellipse, G, LinearGradient, Path, RadialGradient, Stop, Text as SvgText } from "react-native-svg";
import { useColor, useReducedMotion, useScheme } from "./theme";

const TONE: Record<HeroState, string> = { normal: "primary", warm: "warning", over: "danger", exhausted: "warning", setup: "muted" };
const LIQUID = {
  dark: ["#9CCFE6", "#2F6F8F"],
  light: ["#5E9CC7", "#1F4E79"],
  warm: ["#F0C46E", "#B07A12"],
  over: ["#F0927A", "#8E2E1A"],
};
const BACK = "M-100 8 Q-75 0 -50 8 T0 8 T50 8 T100 8 T150 8 T200 8 T250 8 T300 8 V260 H-100 Z";
const WAVE = "M-100 12 Q-75 22 -50 12 T0 12 T50 12 T100 12 T150 12 T200 12 T250 12 T300 12 V260 H-100 Z";

/** The allowance orb: liquid level = what is left today. A flat ring when the phone asks for less motion. */
export function Orb({ state, fill, size = 200 }: { state: HeroState; fill: number; size?: number }) {
  const color = useColor();
  const scheme = useScheme();
  const reduced = useReducedMotion();
  const level = useRef(new Animated.Value(state === "over" ? Math.max(fill, 0.04) : fill)).current;
  const wave = useRef(new Animated.Value(0)).current;
  const tone = color(TONE[state]);
  const unit = size / 200;
  const bowl = 172 * unit;
  const shown = state === "over" ? Math.max(fill, 0.04) : fill; // a last bit of red

  useEffect(() => {
    const spring = Animated.spring(level, { toValue: shown, stiffness: 260, damping: 30, mass: 1, useNativeDriver: true });
    spring.start();
    return () => spring.stop();
  }, [shown, level]);
  useEffect(() => {
    if (reduced) return;
    const loop = Animated.loop(Animated.timing(wave, { toValue: 1, duration: 6000, easing: Easing.linear, useNativeDriver: true }));
    loop.start();
    return () => loop.stop();
  }, [reduced, wave]);

  const percent = Math.round(fill * 100);
  const label = {
    normal: `Allowance orb, ${percent}% left`,
    warm: `Allowance orb, only ${percent}% left`,
    over: "Allowance orb, empty: over today's allowance",
    exhausted: "Allowance orb, empty: this month's pocket money is used up",
    setup: "Allowance not set up yet",
  }[state];
  const box = { accessible: true, accessibilityRole: "image" as const, accessibilityLabel: label, style: { width: size, height: size } };

  if (reduced) {
    const around = 2 * Math.PI * 80;
    return (
      <View {...box}>
        <Svg width={size} height={size} viewBox="0 0 200 200">
          <Circle cx={100} cy={100} r={80} fill="none" stroke={color("border")} strokeWidth={16} />
          {fill > 0 && <Circle cx={100} cy={100} r={80} fill="none" stroke={tone} strokeWidth={16} strokeLinecap="round" strokeDasharray={[around * fill, around]} transform="rotate(-90 100 100)" />}
          <SvgText x={100} y={110} textAnchor="middle" fontSize={28} fontFamily="SpaceGrotesk_700Bold" fill={color("text")}>{`${percent}%`}</SvgText>
        </Svg>
      </View>
    );
  }

  const [top, bottom] = LIQUID[state === "warm" || state === "over" ? state : scheme];
  return (
    <View {...box}>
      <Svg width={size * 1.24} height={size * 1.24} viewBox="-24 -24 248 248" style={{ position: "absolute", left: -size * 0.12, top: -size * 0.12 }}>
        <Defs>
          <RadialGradient id="halo">
            <Stop offset="0.68" stopColor={tone} stopOpacity={0} />
            <Stop offset="0.8" stopColor={tone} stopOpacity={0.26} />
            <Stop offset="1" stopColor={tone} stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Circle cx={100} cy={100} r={120} fill="url(#halo)" />
      </Svg>
      <View style={{ position: "absolute", left: 14 * unit, top: 14 * unit, width: bowl, height: bowl, borderRadius: bowl, overflow: "hidden", backgroundColor: scheme === "dark" ? "rgba(14,13,12,.85)" : "rgba(31,27,22,.18)" }}>
        {shown > 0 && (
          <Animated.View
            style={{
              position: "absolute",
              left: 0,
              top: -12 * unit,
              transform: [
                { translateY: level.interpolate({ inputRange: [0, 1], outputRange: [bowl, 0] }) },
                { translateX: wave.interpolate({ inputRange: [0, 1], outputRange: [0, -100 * unit] }) },
              ],
            }}
          >
            <Svg width={400 * unit} height={260 * unit} viewBox="-100 0 400 260">
              <Defs>
                <LinearGradient id="liquid" x1="0" y1="0" x2="0" y2="1">
                  <Stop offset="0" stopColor={top} />
                  <Stop offset="0.8" stopColor={bottom} />
                </LinearGradient>
              </Defs>
              <Path d={BACK} fill="url(#liquid)" opacity={0.5} />
              <Path d={WAVE} fill="url(#liquid)" />
            </Svg>
          </Animated.View>
        )}
      </View>
      <Svg width={size} height={size} viewBox="0 0 200 200" style={StyleSheet.absoluteFill}>
        <Defs>
          <RadialGradient id="shine" cx="34%" cy="28%" r="78%">
            <Stop offset="0" stopColor="#fff" stopOpacity={0.42} />
            <Stop offset="0.45" stopColor="#fff" stopOpacity={0.06} />
            <Stop offset="1" stopColor="#000" stopOpacity={0.38} />
          </RadialGradient>
        </Defs>
        {state === "over" && (
          <G stroke="#F0927A" strokeWidth={2.4} fill="none" strokeLinecap="round">
            <Path d="M100 20 L92 52 L108 70 L96 98 L112 122" />
            <Path d="M108 70 L132 80" />
            <Path d="M96 98 L70 112" />
          </G>
        )}
        <Circle cx={100} cy={100} r={86} fill="url(#shine)" stroke="#fff" strokeOpacity={0.22} strokeWidth={1.2} />
        <Ellipse cx={70} cy={56} rx={28} ry={13} fill="#fff" opacity={0.32} transform="rotate(-32 70 56)" />
        {(state === "exhausted" || state === "setup") && <Circle cx={100} cy={100} r={95} fill="none" stroke={tone} strokeOpacity={state === "exhausted" ? 1 : 0.6} strokeWidth={state === "exhausted" ? 5 : 2} strokeDasharray={state === "exhausted" ? [14, 8] : [4, 8]} />}
      </Svg>
    </View>
  );
}
