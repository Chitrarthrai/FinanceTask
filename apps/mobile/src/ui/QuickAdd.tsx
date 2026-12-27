import { useEffect, useRef } from "react";
import { Animated, Modal, Pressable, View } from "react-native";
import { aiOn } from "../lib/ai";
import { Icon, T, type IconName } from "./kit";
import { useColor, useReducedMotion } from "./theme";

export type QuickAction = "expense" | "income" | "task" | "note" | "sms" | "scan" | "ask";
const ACTIONS: { id: QuickAction; label: string; icon: IconName; tone: string }[] = [
  { id: "expense", label: "Expense", icon: "out", tone: "danger" }, { id: "income", label: "Income", icon: "in", tone: "success" }, { id: "task", label: "Task", icon: "tasks", tone: "primary" },
];
const PLAIN: typeof ACTIONS = [{ id: "note", label: "Note", icon: "note", tone: "text" }, { id: "sms", label: "Bank SMS", icon: "message", tone: "warning" }];
const AI: typeof ACTIONS = [{ id: "scan", label: "Scan receipt", icon: "scan", tone: "text" }, { id: "ask", label: "Ask AI", icon: "ai", tone: "warning" }];

/** Five actions that fan out over the + button. */
export function QuickAdd({ onPick, onClose }: { onPick: (a: QuickAction) => void; onClose: () => void }) {
  const color = useColor();
  const still = useReducedMotion();
  const at = useRef(new Animated.Value(0)).current;
  useEffect(() => { Animated.spring(at, { toValue: 1, useNativeDriver: true, speed: still ? 1000 : 14, bounciness: still ? 0 : 9 }).start(); }, [at, still]);
  return (
    <Modal transparent animationType="fade" onRequestClose={onClose}>
      <Pressable accessibilityLabel="Close" onPress={onClose} className="flex-1 bg-black/60" />
      <View pointerEvents="box-none" accessibilityViewIsModal className="absolute inset-x-0 bottom-[104px] items-center" style={{ height: 210 }}>
        {[...ACTIONS, ...(aiOn() ? AI : PLAIN)].map((a, i) => {
          const angle = Math.PI * (1 - (i + 0.35) / 4.7), x = Math.cos(angle) * 140, y = -Math.sin(angle) * 140;
          return (
            <Animated.View key={a.id} style={{ position: "absolute", bottom: 0, opacity: at, transform: [{ translateX: at.interpolate({ inputRange: [0, 1], outputRange: [0, x] }) }, { translateY: at.interpolate({ inputRange: [0, 1], outputRange: [0, y] }) }] }}>
              <Pressable accessibilityRole="button" accessibilityLabel={`Add: ${a.label}`} onPress={() => onPick(a.id)} className="items-center gap-s1 active:opacity-70">
                <View className="h-[56px] w-[56px] items-center justify-center rounded-full border border-borderStrong bg-surface1"><Icon name={a.icon} color={color(a.tone)} /></View>
                <T font="semibold" className="text-[11px] text-white">{a.label}</T>
              </Pressable>
            </Animated.View>
          );
        })}
      </View>
    </Modal>
  );
}
