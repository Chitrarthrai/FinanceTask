import type { BudgetData } from "@financetask/api";
import { formatMoney, leftToday } from "@financetask/core";
import { View } from "react-native";
import { T } from "./kit";

/** What is left today, on every page but Home. */
export function LeftToday({ b }: { b: BudgetData }) {
  if (b.health === "unconfigured") return null;
  const left = leftToday(b);
  return (
    <View accessible className="flex-row items-center gap-s2 self-center rounded-full border border-border bg-surface1 px-s3 py-s1">
      <View className={`h-2 w-2 rounded-full ${left < 0 ? "bg-danger" : "bg-primary"}`} />
      <T font="number" className="text-small">{formatMoney(Math.abs(left), b.currency)}</T>
      <T className="text-small text-text2">{left < 0 ? "over today" : "left today"}</T>
    </View>
  );
}
