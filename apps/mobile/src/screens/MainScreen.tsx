import { useBudget } from "@financetask/api";
import { useState } from "react";
import { Pressable, View } from "react-native";
import { Icon, T } from "../ui/kit";
import { useColor } from "../ui/theme";
import { TransactionSheet } from "../ui/TransactionSheet";
import { HomeScreen } from "./HomeScreen";
import { MoneyScreen } from "./MoneyScreen";

/** The two built screens and the dock: Home, add, Money. */
export function MainScreen() {
  const [tab, setTab] = useState<"home" | "money">("home");
  const [adding, setAdding] = useState(false);
  const color = useColor();
  const b = useBudget().data;

  const item = (name: "home" | "money", label: string) => (
    <Pressable accessibilityRole="tab" accessibilityState={{ selected: tab === name }} onPress={() => setTab(name)} className={`h-[54px] w-[92px] items-center justify-center rounded-full ${tab === name ? "bg-primary/15" : ""}`}>
      <Icon name={name} color={color(tab === name ? "text" : "muted")} />
      <T font="semibold" className={`text-[11px] ${tab === name ? "text-text" : "text-muted"}`}>{label}</T>
    </Pressable>
  );

  return (
    <View className="flex-1">
      {tab === "money" && b ? <MoneyScreen b={b} /> : <HomeScreen onSeeAll={() => setTab("money")} />}
      <View className="absolute inset-x-4 bottom-4 h-[68px] flex-row items-center justify-around rounded-full border border-border bg-surface1">
        {item("home", "Home")}
        <Pressable accessibilityRole="button" accessibilityLabel="Add transaction" disabled={!b} onPress={() => setAdding(true)} className="-mt-7 h-[60px] w-[60px] items-center justify-center rounded-full border-4 border-bg bg-primary active:opacity-80 disabled:opacity-60">
          <Icon name="plus" color={color("primaryOn")} size={26} />
        </Pressable>
        {item("money", "Money")}
      </View>
      {adding && b && <TransactionSheet b={b} onClose={() => setAdding(false)} />}
    </View>
  );
}
