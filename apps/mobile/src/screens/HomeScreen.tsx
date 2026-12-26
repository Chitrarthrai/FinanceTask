import { useState } from "react";
import { pocketSpendByCategory, useBudget, useCategories, useCompleteTask, useOpenTasks, useProfile, useTransactions, type BudgetData } from "@financetask/api";
import { budgetOn, dayTitle, dueLabel, errorText, formatMoneyShort, greeting, heroView, longDate, monthName, settingsOn, shortDate, waitingBudget, type HeroState, type LocalDate } from "@financetask/core";
import { Pressable, ScrollView, View } from "react-native";
import { finishWaiting, isWaiting } from "../lib/offline";
import { Button, Card, Loaded, T } from "../ui/kit";
import { Orb } from "../ui/Orb";
import { useCategoryColor } from "../ui/theme";
import { Timeline } from "../ui/Timeline";
import { TransactionRow } from "../ui/TransactionRow";

const TIP: Record<HeroState, string> = { normal: "text-success", warm: "text-success", over: "text-danger", exhausted: "text-warning", setup: "text-text2" };

export function HomeScreen({ onSeeAll, onTasks, onSetup }: { onSeeAll: () => void; onTasks: () => void; onSetup: () => void }) {
  const budget = useBudget();
  const profile = useProfile();
  const b = budget.data;
  const first = profile.data?.fullName?.trim().split(/\s+/)[0];
  const hello = b ? greeting(new Date(), b.timezone) : "Welcome";

  return (
    <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 120, gap: 16 }}>
      <View>
        {b && <T className="text-small text-text2">{longDate(b.today)}</T>}
        <T font="display" accessibilityRole="header" className="text-h2 text-text">{first ? `${hello}, ${first}` : hello}</T>
      </View>
      <Loaded query={budget} what="your budget">{(data) => <Modules key={data.today} b={data} onSeeAll={onSeeAll} onTasks={onTasks} onSetup={onSetup} />}</Loaded>
    </ScrollView>
  );
}

function Modules({ b, onSeeAll, onTasks, onSetup }: { b: BudgetData; onSeeAll: () => void; onTasks: () => void; onSetup: () => void }) {
  const [day, setDay] = useState<LocalDate>(b.today);
  const asOf = day === b.today ? b : budgetOn(b.plan, b.spends, day);
  const hero = heroView(asOf, b.currency);
  const waiting = day === b.today ? waitingBudget(b.plan, b.spends, b.today) : null;
  const short = (m: number) => formatMoneyShort(m, b.currency);
  const sum = (lines: { amount: number }[]) => lines.reduce((t, l) => t + l.amount, 0);
  const s = settingsOn(b.plan, b.today);
  const savings = b.savings;
  return (
    <>
      <Card className="items-center gap-s2">
        <Orb state={hero.state} fill={hero.fill} />
        <T font="medium" className="text-text2">{day === b.today ? hero.label : `${hero.label.replace("today", "that day")} · ${shortDate(day)}`}</T>
        <T testID="hero-remaining" accessibilityLiveRegion="polite" adjustsFontSizeToFit numberOfLines={1} font={hero.state === "normal" ? "number" : "numberLight"} className={hero.state === "over" ? "text-danger" : "text-text"} style={{ fontSize: 48, lineHeight: 58 }}>{hero.amount}</T>
        <T className="text-center text-small text-text2">{hero.detail}</T>
        {hero.state === "setup" ? <Button label="Set up my budget" onPress={onSetup} /> : waiting !== null && hero.state !== "exhausted" ? <T font="semibold" className="text-center text-small text-text2">{`Your new budget starts tomorrow: ${short(waiting)} a day`}</T> : hero.tip && <T font="semibold" className={`text-center text-small ${TIP[hero.state]}`}>{hero.tip}</T>}
      </Card>
      <Timeline days={b.timeline} today={b.today} selected={day} onSelect={setDay} currency={b.currency} />
      <View className="flex-row flex-wrap gap-s3">
        <Tile label="Monthly salary" value={short(s.monthlySalary)} />
        <Tile label="Fixed costs" value={short(sum(s.fixed) + sum(s.variable))} />
        <Tile label="Savings" value={short(savings)} />
        <Tile label="Emergency fund" value={short(b.emergencyRemaining)} />
      </View>
      <Spending b={b} onSeeAll={onSeeAll} />
      <NextUp b={b} onTasks={onTasks} />
    </>
  );
}

const Tile = ({ label, value }: { label: string; value: string }) => (
  <View accessible className="min-w-[140px] flex-1 rounded-lg border border-border bg-surface1/80 p-s4">
    <T className="text-small text-text2">{label}</T>
    <T font="number" className="text-h3 text-text">{value}</T>
  </View>
);

function Spending({ b, onSeeAll }: { b: BudgetData; onSeeAll: () => void }) {
  const month = b.today.slice(0, 7);
  const transactions = useTransactions(month);
  const categories = useCategories();
  const color = useCategoryColor();
  const query = { data: transactions.data && categories.data ? { list: transactions.data, cats: categories.data } : undefined, error: transactions.error ?? categories.error, refetch: () => Promise.all([transactions.refetch(), categories.refetch()]) };
  return (
    <>
      <Card className="gap-s3">
        <T font="semibold" accessibilityRole="header">Where it went</T>
        <Loaded query={query} what="your spending">
          {({ list, cats }) => {
            const rows = pocketSpendByCategory(list, cats, b.today);
            if (rows.length === 0) return <T className="text-small text-text2">{`No pocket money spent in ${monthName(month)} yet.`}</T>;
            return rows.slice(0, 8).map((r) => (
              <View key={r.id ?? "none"} accessible className="gap-s1">
                <View className="flex-row justify-between"><T className="text-small text-text">{r.name}</T><T font="number" className="text-small text-text">{formatMoneyShort(r.amount, b.currency)}</T></View>
                <View className="h-2 overflow-hidden rounded-full bg-border"><View className="h-2 rounded-full" style={{ width: `${(r.amount / rows[0].amount) * 100}%`, backgroundColor: color(r.color) }} /></View>
                {r.limit !== null && r.limit > 0 && r.amount / r.limit >= 0.85 && <T className="text-caption text-warning">{`${Math.round((r.amount / r.limit) * 100)}% of ${formatMoneyShort(r.limit, b.currency)}, ${r.amount > r.limit ? "over limit" : "near limit"}`}</T>}
              </View>
            ));
          }}
        </Loaded>
      </Card>
      <Card>
        <View className="min-h-[44px] flex-row items-center justify-between">
          <T font="semibold" accessibilityRole="header">Recent</T>
          <Pressable accessibilityRole="button" hitSlop={12} onPress={onSeeAll}><T font="semibold" className="text-small text-primary">All transactions</T></Pressable>
        </View>
        <Loaded query={query} what="your transactions">
          {({ list, cats }) => list.length === 0 ? <T className="text-small text-text2">Nothing logged this month yet.</T> : list.slice(0, 5).map((t) => (
            <TransactionRow key={t.id} t={t} category={cats.find((c) => c.id === t.categoryId)} currency={b.currency} timeZone={b.timezone} when={t.localDate === b.today ? undefined : dayTitle(t.localDate, b.today).split(" · ")[0]} />
          ))}
        </Loaded>
      </Card>
    </>
  );
}

function NextUp({ b, onTasks }: { b: BudgetData; onTasks: () => void }) {
  const tasks = useOpenTasks(3);
  const complete = useCompleteTask();
  return (
    <Card>
      <View className="min-h-[44px] flex-row items-center justify-between">
        <T font="semibold" accessibilityRole="header" className="text-text">Next up</T>
        <Pressable accessibilityRole="button" hitSlop={12} onPress={onTasks}><T font="semibold" className="text-small text-primary">All tasks</T></Pressable>
      </View>
      <Loaded query={tasks} what="your tasks">
        {(list) => list.length === 0 ? <T className="text-small text-text2">Nothing waiting. Enjoy it.</T> : list.map((t) => (
          <View key={t.id} className="min-h-[56px] flex-row items-center gap-s2 border-t border-border">
            <Pressable accessibilityRole="button" accessibilityLabel={`Mark ${t.title} done`} disabled={complete.isPending} onPress={() => (isWaiting(t.id) ? finishWaiting(t.id, "done") : complete.mutate(t.id))} className="h-[44px] w-[44px] items-center justify-center disabled:opacity-50">
              <View className="h-5 w-5 rounded-sm border-2 border-borderStrong" />
            </Pressable>
            <View className="min-w-0 flex-1"><T font="medium" className="text-small text-text" numberOfLines={1}>{t.title}</T><T className="text-caption text-muted">{dueLabel(t.dueAt, b.timezone, b.today)}</T></View>
            <T font="semibold" className={`text-caption ${{ low: "text-success", medium: "text-text2", high: "text-warning", urgent: "text-danger" }[t.priority]}`}>{t.priority.toUpperCase()}</T>
          </View>
        ))}
      </Loaded>
      {complete.isError && <T accessibilityRole="alert" className="text-small text-danger">{`Couldn't mark it done. ${errorText(complete.error, "Try again.")}`}</T>}
    </Card>
  );
}
