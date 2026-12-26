import { useEffect, useRef } from "react";
import { Animated } from "react-native";
import { useReducedMotion } from "./theme";

/** The number inside rolls into place when it changes. */
export function Rolling({ value, children }: { value: string; children: React.ReactNode }) {
  const still = useReducedMotion();
  const at = useRef(new Animated.Value(1)).current;
  const before = useRef(value);
  useEffect(() => {
    if (before.current === value) return;
    before.current = value;
    if (still) return;
    at.setValue(0);
    const roll = Animated.spring(at, { toValue: 1, useNativeDriver: true, speed: 16, bounciness: 6 });
    roll.start();
    return () => { roll.stop(); at.setValue(1); };
  }, [value, still, at]);
  return <Animated.View style={{ opacity: at, transform: [{ translateY: at.interpolate({ inputRange: [0, 1], outputRange: [22, 0] }) }] }}>{children}</Animated.View>;
}
