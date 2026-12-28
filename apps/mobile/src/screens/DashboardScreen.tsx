import { useState } from "react";
import { signOut, useApiClient, useBudget } from "@financetask/api";
import { formatMoney } from "@financetask/core";
import { Pressable, Text, View } from "react-native";

const outline = "min-h-[44px] items-center justify-center self-start rounded-md border border-border px-s4";

function Hero() {
  const budget = useBudget();
  if (budget.isError) {
    return (
      <View className="gap-s3">
        <Text accessibilityRole="alert" className="text-text">Couldn't load your budget. {budget.error.message}</Text>
        <Pressable accessibilityRole="button" className={outline} onPress={() => void budget.refetch()}>
          <Text className="text-text">Try again</Text>
        </Pressable>
      </View>
    );
  }
  if (!budget.isSuccess) return <Text className="text-text">Loading your budget…</Text>;

  const { health, remainingToday, currency, daysRemaining, poolRemaining } = budget.data;
  if (health === "unconfigured") return <Text className="text-h2 font-bold text-text">Finish setup</Text>;
  return (
    <>
      <Text testID="hero-remaining" className="text-h1 font-bold text-text">
        {remainingToday < 0
          ? `${formatMoney(-remainingToday, currency)} over today`
          : `You can spend ${formatMoney(remainingToday, currency)} more today`}
      </Text>
      <Text className="text-textMuted">
        {formatMoney(poolRemaining, currency)} pocket money, {daysRemaining} {daysRemaining === 1 ? "day" : "days"} left
      </Text>
    </>
  );
}

export function DashboardScreen() {
  const client = useApiClient();
  const [error, setError] = useState<string | null>(null);
  const onSignOut = () => {
    setError(null);
    signOut(client).catch((e: unknown) => setError(e instanceof Error ? e.message : "Couldn't sign out"));
  };
  return (
    <View className="flex-1 gap-s5 p-s5">
      <View className="gap-s2 rounded-lg bg-surface1 p-s5">
        <Hero />
      </View>
      {error && <Text accessibilityRole="alert" className="text-danger">{error}</Text>}
      <Pressable accessibilityRole="button" className={outline} onPress={onSignOut}>
        <Text className="text-text">Sign out</Text>
      </Pressable>
    </View>
  );
}
