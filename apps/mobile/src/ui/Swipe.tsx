import { useMemo, useRef, useState } from "react";
import { Animated, PanResponder, View } from "react-native";
import { T } from "./kit";

const FAR = 96;
/** Swipe a row to the side to act on it. The same action is always in the row's own sheet, for those who can't swipe. */
export function Swipe({ to, label, tone, onSwipe, children }: { to: "left" | "right"; label: string; tone: "bg-danger/25" | "bg-success/25"; onSwipe: () => void; children: React.ReactNode }) {
  const x = useRef(new Animated.Value(0)).current;
  const [moving, setMoving] = useState(false);
  const sign = to === "right" ? 1 : -1;
  const pan = useMemo(() => {
    const back = () => Animated.spring(x, { toValue: 0, useNativeDriver: true, bounciness: 0 }).start(() => setMoving(false));
    return PanResponder.create({
      // Only a clearly sideways move: the list still scrolls and the row can still be tapped.
      onMoveShouldSetPanResponder: (_, g) => g.dx * sign > 14 && Math.abs(g.dx) > 2 * Math.abs(g.dy),
      onPanResponderGrant: () => setMoving(true),
      onPanResponderMove: (_, g) => x.setValue(sign * Math.min(160, Math.max(0, g.dx * sign))),
      onPanResponderRelease: (_, g) => { back(); if (g.dx * sign > FAR) onSwipe(); },
      onPanResponderTerminate: back,
    });
  }, [x, sign, onSwipe]);
  return (
    <View className="overflow-hidden" {...pan.panHandlers}>
      {moving && <View className={`absolute inset-0 justify-center px-s4 ${tone} ${to === "right" ? "items-start" : "items-end"}`}><T font="semibold" className="text-small">{label}</T></View>}
      <Animated.View style={{ transform: [{ translateX: x }] }}><View className={moving ? "bg-surface1" : ""}>{children}</View></Animated.View>
    </View>
  );
}
