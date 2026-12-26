import { useBudget } from "@financetask/api";
import type { BudgetForm } from "@financetask/core";
import { useEffect, useState } from "react";
import { ActivityIndicator, BackHandler, Pressable, View } from "react-native";
import { Button, Icon, T, type IconName } from "../ui/kit";
import { useColor } from "../ui/theme";
import { OfflineBar } from "../ui/OfflineBar";
import { TransactionSheet } from "../ui/TransactionSheet";
import { HomeScreen } from "./HomeScreen";
import { MoneyScreen } from "./MoneyScreen";
import { SetupScreen } from "./SetupScreen";
import { SettingsScreen } from "./SettingsScreen";
import { TasksScreen } from "./TasksScreen";

type Tab = "home" | "money" | "tasks" | "settings";

/** The screens and the dock: Home, Money, add, Tasks, Settings. */
export function MainScreen() {
  const [tab, setTab] = useState<Tab>("home");
  const [adding, setAdding] = useState(false);
  const [setup, setSetup] = useState(false);
  const [started, setStarted] = useState(false); // the setup stays in the background, so "Finish later" keeps the answers
  const [draft, setDraft] = useState<BudgetForm | null>(null); // budget edits outlive the Settings tab
  const color = useColor();
  const budget = useBudget();
  const b = budget.data;

  // Back goes to Home first, and only from there out of the app.
  useEffect(() => {
    if (tab === "home" && !setup) return;
    const sub = BackHandler.addEventListener("hardwareBackPress", () => { setSetup(false); setTab("home"); return true; });
    return () => sub.remove();
  }, [tab, setup]);

  const item = (name: Tab & IconName, label: string) => (
    <Pressable accessibilityRole="tab" accessibilityState={{ selected: tab === name }} onPress={() => setTab(name)} className={`h-[54px] flex-1 items-center justify-center rounded-full ${tab === name ? "bg-primary/15" : ""}`}>
      <Icon name={name} color={color(tab === name ? "text" : "muted")} />
      <T font="semibold" className={`text-[11px] ${tab === name ? "text-text" : "text-muted"}`}>{label}</T>
    </Pressable>
  );
  const needsBudget = budget.error
    ? <View className="gap-s3 p-s5"><T accessibilityRole="alert">Couldn't load your data. Check your connection.</T><Button kind="outline" label="Try again" onPress={() => void budget.refetch()} /></View>
    : <ActivityIndicator className="flex-1" accessibilityLabel="Loading" />;

  return (
    <View className="flex-1">
      <OfflineBar zone={b?.timezone ?? "Asia/Kolkata"} currency={b?.currency ?? "INR"} />
      {started && b?.health === "unconfigured" && <View style={{ flex: 1, display: setup ? "flex" : "none" }}><SetupScreen b={b} onClose={() => { setSetup(false); setTab("home"); }} /></View>}
      {!(setup && b?.health === "unconfigured") && <>
      {tab === "home" ? <HomeScreen onAdd={() => setAdding(true)} onSeeAll={() => setTab("money")} onTasks={() => setTab("tasks")} onSetup={() => { setStarted(true); setSetup(true); }} />
        : tab === "settings" ? <SettingsScreen b={b} draft={draft} setDraft={setDraft} />
        : !b ? needsBudget : tab === "money" ? <MoneyScreen b={b} /> : <TasksScreen b={b} />}
      <View className="absolute inset-x-4 bottom-4 h-[68px] flex-row items-center gap-s1 rounded-full border border-border bg-surface1 px-s2">
        {item("home", "Home")}
        {item("money", "Money")}
        <Pressable accessibilityRole="button" accessibilityLabel="Add transaction" disabled={!b} onPress={() => setAdding(true)} className="-mt-7 h-[60px] w-[60px] items-center justify-center rounded-full border-4 border-bg bg-primary active:opacity-80 disabled:opacity-60">
          <Icon name="plus" color={color("primaryOn")} size={26} />
        </Pressable>
        {item("tasks", "Tasks")}
        {item("settings", "Settings")}
      </View>
      </>}
      {adding && b && <TransactionSheet b={b} onClose={() => setAdding(false)} />}
    </View>
  );
}
