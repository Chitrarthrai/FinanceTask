import { useBudget, useOpenTasks, useProfile, useTasks, useTransactions, type BudgetData } from "@financetask/api";
import { heroView, moodOf, type BudgetForm } from "@financetask/core";
import { useCallback, useEffect, useState, type ComponentProps } from "react";
import { ActivityIndicator, BackHandler, Pressable, View } from "react-native";
import { aiOn } from "../lib/ai";
import { useEntry, type Entry } from "../lib/entry";
import { setWidgets } from "../lib/phone";
import { usePrivacy, useRemindersOn, useTheme } from "../lib/prefs";
import { setMood } from "../ui/Aurora";
import { plan, planReminders } from "../lib/reminders";
import { widgetData } from "../lib/widgets";
import { Button, Icon, T, type IconName } from "../ui/kit";
import { useColor } from "../ui/theme";
import { OfflineBar } from "../ui/OfflineBar";
import { AssistantSheet } from "../ui/AssistantSheet";
import { CommandSheet, type Place } from "../ui/CommandSheet";
import { QuickAdd, type QuickAction } from "../ui/QuickAdd";
import { TransactionSheet, type EntryStart } from "../ui/TransactionSheet";
import { useBehindLock } from "../ui/LockGate";
import { HomeScreen } from "./HomeScreen";
import { MoneyScreen } from "./MoneyScreen";
import { SetupScreen } from "./SetupScreen";
import { SettingsScreen } from "./SettingsScreen";
import { TasksScreen } from "./TasksScreen";

type Tab = "home" | "money" | "tasks" | "settings";
interface First { n: number; money?: ComponentProps<typeof MoneyScreen>["first"]; tasks?: ComponentProps<typeof TasksScreen>["first"] }

/** The screens and the dock: Home, Money, add, Tasks, Settings. */
export function MainScreen() {
  const [tab, setTab] = useState<Tab>("home");
  const [adding, setAdding] = useState<EntryStart | null>(null);
  const [fan, setFan] = useState(false);
  const [searching, setSearching] = useState(false);
  const [first, setFirst] = useState<First>({ n: 0 }); // where a page starts when something else opened it
  const [asking, setAsking] = useState<{ open: boolean; text: string; scan?: number } | null>(null); // null: not used yet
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

  const go = (to: Tab, then: Omit<First, "n"> = {}) => { setFan(false); setSearching(false); setFirst((f) => ({ n: f.n + 1, ...then })); setTab(to); };
  const quick = (a: QuickAction) => {
    if (a === "task") go("tasks", { tasks: { add: {} } });
    else if (a === "note") go("tasks", { tasks: { part: "notes", newNote: true } });
    else if (a === "sms") go("money", { money: { part: "review" } });
    else if (a === "scan" || a === "ask") { setFan(false); setAsking((was) => ({ open: true, text: "", scan: (was?.scan ?? 0) + Number(a === "scan") })); }
    else { setFan(false); setAdding({ type: a }); }
  };
  const shutAsking = () => setAsking((was) => ({ ...was, open: false, text: "" }));
  const place = (p: Place) => {
    if (p === "review" || p === "categories" || p === "insights" || p === "repeats") go("money", { money: { part: p } });
    else if (p === "board" || p === "calendar" || p === "notes") go("tasks", { tasks: { part: p } });
    else go(p);
  };

  const [entry, setEntry] = useState<Entry | null>(null); // it waits until the budget is there and the app is unlocked
  const behindLock = useBehindLock();
  useEntry(useCallback((e: Entry) => setEntry(e), []));
  if (entry && b && !behindLock) {
    setEntry(null);
    setAdding(null);
    if ("shared" in entry) go("money", { money: { part: "review", shared: entry.shared } });
    else {
      const [what, kind] = entry.open.split("/");
      if (what === "add" && (kind === "expense" || kind === "income" || kind === "task" || kind === "note")) quick(kind);
      else if (what === "tasks" || what === "insights") place(what);
      else go("home");
    }
  }

  const item = (name: Tab & IconName, label: string) => (
    <Pressable accessibilityRole="tab" accessibilityState={{ selected: tab === name }} onPress={() => go(name)} className={`h-[54px] flex-1 items-center justify-center rounded-full ${tab === name ? "bg-primary/15" : ""}`}>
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
      {tab === "home" ? <HomeScreen onAsk={aiOn() ? () => setAsking((was) => ({ ...was, open: true, text: "" })) : undefined} onRepeats={() => place("repeats")} onSearch={() => setSearching(true)} onAdd={() => setAdding({})} onSeeAll={() => setTab("money")} onCategory={(id) => go("money", { money: { category: id ?? "none" } })} onTasks={() => setTab("tasks")} onSetup={() => { setStarted(true); setSetup(true); }} />
        : tab === "settings" ? <SettingsScreen b={b} draft={draft} setDraft={setDraft} />
        : !b ? needsBudget : tab === "money" ? <MoneyScreen key={first.n} b={b} first={first.money} /> : <TasksScreen key={first.n} b={b} first={first.tasks} />}
      <View className="absolute inset-x-4 bottom-4 h-[68px] flex-row items-center gap-s1 rounded-full border border-border bg-surface1 px-s2">
        {item("home", "Home")}
        {item("money", "Money")}
        <Pressable accessibilityRole="button" accessibilityLabel="Add" accessibilityHint="Opens five things to add. Hold for an expense." disabled={!b} onPress={() => setFan(true)} onLongPress={() => setAdding({})} className="-mt-7 h-[60px] w-[60px] items-center justify-center rounded-full border-4 border-bg bg-primary active:opacity-80 disabled:opacity-60">
          <Icon name="plus" color={color("primaryOn")} size={26} />
        </Pressable>
        {item("tasks", "Tasks")}
        {item("settings", "Settings")}
      </View>
      </>}
      {b && <Outside b={b} />}
      {fan && <QuickAdd onPick={quick} onClose={() => setFan(false)} />}
      {searching && b && <CommandSheet b={b} onAsk={aiOn() ? (text) => { setSearching(false); setAsking((was) => ({ ...was, open: true, text })); } : undefined} onClose={() => setSearching(false)} onPlace={place} onExpense={(d) => { setSearching(false); setAdding(d); }} onTask={(title) => go("tasks", { tasks: { add: { title } } })} onOpen={(t) => go("money", { money: { open: t } })} />}
      {asking && b && <AssistantSheet b={b} open={asking.open} first={asking.text} scanNow={asking.scan} onClose={shutAsking} onEdit={({ ready }) => {
        shutAsking();
        if (ready.kind === "task") go("tasks", { tasks: { add: { title: ready.input.title, date: ready.date ?? undefined } } });
        else setAdding({ type: ready.input.type, amount: ready.input.amount, title: ready.input.title, date: ready.date });
      }} />}
      {adding && b && <TransactionSheet b={b} start={adding} onClose={() => setAdding(null)} />}
    </View>
  );
}

/** Keeps the widgets and the planned reminders in step with what is on screen. */
function Outside({ b }: { b: BudgetData }) {
  const next = useOpenTasks(3).data, list = useTransactions(b.today.slice(0, 7)).data, hidden = usePrivacy();
  useEffect(() => { if (next) setWidgets(widgetData(b, next, list, hidden)); }, [b, next, list, hidden]);
  const theme = useTheme();
  useEffect(() => { setMood(theme === "money" ? moodOf(heroView(b, b.currency).state, b.timeline, b.today) : null); return () => setMood(null); }, [b, theme]);
  const on = useRemindersOn(), tasks = useTasks().data, quiet = useProfile().data?.quietHours;
  useEffect(() => {
    if (on && (!tasks || quiet === undefined)) return; // not known yet: what was planned stays
    const timer = setTimeout(() => void planReminders(on ? plan(tasks!, b.timezone, quiet ?? null, new Date(), hidden) : []).catch(() => undefined), 500);
    return () => clearTimeout(timer);
  }, [on, tasks, quiet, b.timezone, hidden]);
  return null;
}
