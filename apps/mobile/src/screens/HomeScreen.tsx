import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { billsOf, kindOn, pocketSpendByCategory, toSpendEntry, useBudget, useCategories, useCompleteTask, useOpenTasks, useProfile, useRepeats, useTransactions, type BudgetData } from "@financetask/api";
import { budgetOn, dayTitle, daysInMonth, formatMoney, nth, weekdayDate, dueLabel, errorText, formatMoneyShort, greeting, heroView, longDate, monthName, percentOf, settingsOn, shortDate, waitingBudget, type HeroState, type LocalDate } from "@financetask/core";
import { Pressable, ScrollView, useWindowDimensions, View } from "react-native";
import { finishWaiting, isWaiting } from "../lib/offline";
import { setHero, setPrivacy, useHero, usePrivacy } from "../lib/prefs";
import { Bead } from "../ui/Bead";
import { Button, Card, Choice, IconButton, Loaded, T } from "../ui/kit";
import { MilkyWay } from "../ui/MilkyWay";
import { Orb } from "../ui/Orb";
import { Rolling } from "../ui/Rolling";
import { useCategoryColor } from "../ui/theme";
import { Timeline } from "../ui/Timeline";
import { TransactionRow } from "../ui/TransactionRow";

const TIP: Record<HeroState, string> = { normal: "text-success", warm: "text-success", over: "text-danger", exhausted: "text-warning", setup: "text-text2" };

interface Go { onSeeAll: () => void; onRepeats: () => void; onCategory: (id: string | null) => void; onTasks: () => void; onSetup: () => void; onAdd: () => void; onSearch: () => void; /** Only when the AI is switched on. */ onAsk?: () => void }

export function HomeScreen(go: Go) {
  const budget = useBudget();
  const profile = useProfile();
  const hidden = usePrivacy();
  const b = budget.data;
  const first = profile.data?.fullName?.trim().split(/\s+/)[0];
  const hello = b ? greeting(new Date(), b.timezone) : "Welcome";

  return (
    <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 120, gap: 16 }}>
      <View className="flex-row items-center gap-s2">
        <View className="min-w-0 flex-1">
          {b && <T className="text-small text-text2">{longDate(b.today)}</T>}
          <T font="display" accessibilityRole="header" className="text-h2 text-text">{first ? `${hello}, ${first}` : hello}</T>
        </View>
        {go.onAsk && <IconButton icon="ai" label="Assistant" disabled={!b} onPress={go.onAsk} />}
        <IconButton icon="search" label="Search or add" disabled={!b} onPress={go.onSearch} />
        <IconButton icon={hidden ? "eyeOff" : "eye"} label={hidden ? "Show amounts" : "Hide amounts"} onPress={() => setPrivacy(!hidden)} />
      </View>
      <Loaded query={budget} what="your budget">{(data) => <Modules key={data.today} b={data} {...go} />}</Loaded>
    </ScrollView>
  );
}

function Modules({ b, onSeeAll, onRepeats, onCategory, onTasks, onSetup, onAdd }: Go & { b: BudgetData }) {
  const [day, setDay] = useState<LocalDate>(b.today);
  const asOf = day === b.today ? b : budgetOn(b.plan, b.spends, day);
  const hero = heroView(asOf, b.currency);
  const waiting = waitingBudget(b.plan, b.spends, b.today);
  const short = (m: number) => formatMoneyShort(m, b.currency);
  const sum = (lines: { amount: number }[]) => lines.reduce((t, l) => t + l.amount, 0);
  const s = settingsOn(b.plan, b.today);
  const entry = b.timeline.find((d) => d.date === day), past = day !== b.today;
  if (hero.state === "setup" && !past) return <NewUser hero={hero} onSetup={onSetup} onAdd={onAdd} onTasks={onTasks} />;
  if (past && entry) {
    const spent = entry.spent ?? 0, spare = entry.allowance - spent;
    return (
      <>
        <View className="flex-row items-center gap-s2 rounded-lg border border-borderStrong bg-surface2 py-s1 pl-s4">
          <T className="flex-1 text-small"><T font="semibold" className="text-small">{`Viewing ${shortDate(day)}`}</T>, not today</T>
          <Button kind="text" label="Back to today" onPress={() => setDay(b.today)} />
        </View>
        <View className="items-center gap-s1">
          <View style={{ opacity: 0.45 }} importantForAccessibility="no-hide-descendants"><Orb state={hero.state} fill={hero.fill} /></View>
          <T className="text-small text-text2">{`Spent on ${weekdayDate(day)}`}</T>
          <T testID="hero-past" accessibilityLiveRegion="polite" adjustsFontSizeToFit numberOfLines={1} font="numberLight" className="text-text2" style={{ fontSize: 44, lineHeight: 54 }}>{formatMoney(spent, b.currency)}</T>
          <T className="text-center text-small text-text2">{entry.noBudget ? "Your budget hadn't started yet" : hero.state === "exhausted" ? "The month's pocket money was used up" : `of ${formatMoney(entry.allowance, b.currency)} that day · ${spare < 0 ? `${short(-spare)} over` : "under ✓"}`}</T>
        </View>
        <Timeline days={b.timeline} today={b.today} selected={day} onSelect={setDay} currency={b.currency} />
        <ThatDay b={b} day={day} />
      </>
    );
  }
  return (
    <>
      <View className="items-center gap-s2 pb-s2">
        <Visual b={b} state={hero.state} fill={hero.fill} onCategory={onCategory} />
        <T font="medium" className="text-text2">{hero.label}</T>
        <Rolling value={hero.amount}><T testID="hero-remaining" accessibilityLiveRegion="polite" adjustsFontSizeToFit numberOfLines={1} font={hero.state === "normal" ? "number" : "numberLight"} className={hero.state === "over" ? "text-danger" : "text-text"} style={{ fontSize: 48, lineHeight: 58 }}>{hero.amount}</T></Rolling>
        <T className="text-center text-small text-text2">{hero.detail}</T>
        {waiting !== null && hero.state !== "exhausted" ? <T font="semibold" className="text-center text-small text-text2">{`Your new budget starts tomorrow: ${short(waiting)} a day`}</T> : hero.tip && <T font="semibold" className={`text-center text-small ${TIP[hero.state]}`}>{hero.tip}</T>}
      </View>
      <Timeline days={b.timeline} today={b.today} selected={day} onSelect={setDay} currency={b.currency} />
      <Spending b={b} />
      <View className="flex-row flex-wrap gap-s3">
        <Income b={b} />
        <Tile label="Fixed costs" value={short(sum(s.fixed) + sum(s.variable))} note={[...s.fixed, ...s.variable].slice(0, 3).map((l) => l.name).join(", ") || "None yet"} />
        <Tile label="Savings" value={short(b.savings)} note={s.savings.mode === "percent" ? `${s.savings.value}% of salary` : "Set aside each month"} />
        <Tile label="Emergency fund" value={short(b.emergencyRemaining)} note={b.emergencyUsed > 0 ? `${short(b.emergencyUsed)} used this month` : b.emergencyRemaining === 0 ? "Nothing set aside" : "Untouched"} />
      </View>
      <Bills b={b} onRepeats={onRepeats} />
      <NextUp b={b} onTasks={onTasks} />
      <Recent b={b} onSeeAll={onSeeAll} />
    </>
  );
}

/** The orb or the Milky Way, with the switch between them. */
function Visual({ b, state, fill, onCategory }: { b: BudgetData; state: HeroState; fill: number; onCategory: Go["onCategory"] }) {
  const chosen = useHero();
  const later = useDeferredValue(chosen);
  // Drawing the Milky Way takes a phone a moment. It happens out of sight once Home is there, so switching only shows it.
  const [drawn, setDrawn] = useState(false);
  useEffect(() => { const timer = setTimeout(() => setDrawn(true), 1200); return () => clearTimeout(timer); }, []);
  // Drawn already: shown together with the switch, and starts turning just after. Otherwise the switch moves first.
  const galaxy = (drawn ? chosen : later) === "galaxy";
  return (
    <View className="w-full items-center gap-s3">
      <Choice options={[{ value: "orb", label: "Orb" }, { value: "galaxy", label: "Milky Way" }]} value={chosen} onChange={setHero} />
      <View className="w-full items-center">
        {!galaxy && <Orb state={state} fill={fill} />}
        {/* Not quite 0: at 0 Android doesn't draw it. */}
        {(galaxy || drawn) && <View className="w-full" pointerEvents={galaxy ? "auto" : "none"} importantForAccessibility={galaxy ? "auto" : "no-hide-descendants"} accessibilityElementsHidden={!galaxy} style={galaxy ? undefined : { position: "absolute", top: 0, opacity: 0.004 }}><Galaxy active={later === "galaxy"} b={b} state={state} fill={fill} onCategory={onCategory} /></View>}
      </View>
    </View>
  );
}
function Galaxy({ active, b, state, fill, onCategory }: { active: boolean; b: BudgetData; state: HeroState; fill: number; onCategory: Go["onCategory"] }) {
  const { width } = useWindowDimensions();
  const query = useMonth(b);
  const list = query.data?.list, cats = query.data?.cats;
  const open = useRef(onCategory);
  useEffect(() => { open.current = onCategory; });
  const onOpen = useCallback((id: string | null) => open.current(id), []);
  const rows = useMemo(() => (list && cats ? pocketSpendByCategory(list, cats, b.today) : []), [list, cats, b.today]);
  const colors = useMemo(() => new Map(cats?.map((c) => [c.id, c.color])), [cats]);
  return <Loaded query={query} what="the Milky Way">{({ list: all }) => <MilkyWay active={active} rows={rows} transactions={all} colors={colors} state={state} fill={fill} dayOfMonth={Number(b.today.slice(8))} currency={b.currency} width={Math.min(width - 32, 400)} onCategory={onOpen} />}</Loaded>;
}

/** Before there is a budget: an empty orb and what can be done first. */
function NewUser({ hero, onSetup, onAdd, onTasks }: { hero: ReturnType<typeof heroView>; onSetup: () => void; onAdd: () => void; onTasks: () => void }) {
  return (
    <>
      <View className="items-center gap-s2">
        <Orb state="setup" fill={0} />
        <T font="medium" className="text-text2">{hero.label}</T>
        <T testID="hero-remaining" font="numberLight" style={{ fontSize: 48, lineHeight: 58 }}>{hero.amount}</T>
        <T className="text-center text-small text-text2">{hero.detail}</T>
        <Button label="Set up my budget" onPress={onSetup} />
      </View>
      <Card className="gap-s2">
        <T font="semibold" accessibilityRole="header">Or look around first</T>
        <T className="text-small text-text2">What you add now is counted once your budget is there.</T>
        <Button kind="outline" label="Add an expense" onPress={onAdd} />
        <Button kind="outline" label="Write down a task" onPress={onTasks} />
      </Card>
    </>
  );
}

/** What that day's money went on. Rows the "Spent" figure leaves out say why. */
function ThatDay({ b, day }: { b: BudgetData; day: LocalDate }) {
  const color = useCategoryColor();
  const query = useMonth(b);
  return (
    <Card>
      <T font="semibold" accessibilityRole="header" className="pb-s2">That day's spending</T>
      <Loaded query={query} what="that day's spending">
        {({ list, cats }) => {
          const kinds = new Map(cats.map((c) => [c.id, { kind: kindOn(c, day) }]));
          const rows = list.filter((t) => t.localDate === day && t.type === "expense" && t.reviewStatus !== "rejected");
          if (rows.length === 0) return <T className="text-small text-text2">Nothing spent that day.</T>;
          return rows.map((t) => {
            const why = t.reviewStatus !== "approved" ? "To review" : toSpendEntry(t, kinds).countsAgainstPocket ? null : "Not pocket money";
            return (
              <View key={t.id} accessible className="min-h-[52px] flex-row items-center gap-s3 border-t border-border">
                <Bead size={24} color={color(cats.find((c) => c.id === t.categoryId)?.color ?? null)} />
                <View className="min-w-0 flex-1"><T numberOfLines={1} className="text-small">{t.title}</T>{why && <T className="text-caption text-text2">{why}</T>}</View>
                <T font="number" className="text-small">{`−${formatMoney(t.amount, b.currency)}`}</T>
              </View>
            );
          });
        }}
      </Loaded>
    </Card>
  );
}

/** What is still to be paid in the next month. */
function Bills({ b, onRepeats }: { b: BudgetData; onRepeats: () => void }) {
  const color = useCategoryColor();
  const month = useMonth(b), repeats = useRepeats();
  const list = month.data?.list, cats = month.data?.cats, every = repeats.data;
  const bills = useMemo(() => (list && cats && every ? billsOf(b, list, cats, every) : undefined), [b, list, cats, every]);
  return (
    <Card>
      <View className="flex-row items-center justify-between"><T font="semibold" accessibilityRole="header">Bills coming up</T><Button kind="text" label="Repeats" onPress={onRepeats} /></View>
      <Loaded query={{ data: bills, error: month.error ?? repeats.error, refetch: () => Promise.all([month.refetch(), repeats.refetch()]) }} what="your bills">
        {(all) => all.length === 0 ? <T className="text-small text-text2">Nothing due in the next month.</T> : <>
          {all.slice(0, 4).map((x) => (
            <View key={x.key} accessible className="min-h-[52px] flex-row items-center gap-s3 border-t border-border">
              <Bead size={24} color={color(cats?.find((c) => c.id === x.categoryId)?.color ?? null)} />
              <View className="min-w-0 flex-1"><T numberOfLines={1} className="text-small">{x.name}</T><T className={`text-caption ${x.late ? "text-warning" : "text-text2"}`}>{x.note}</T></View>
              <T font="number" className="text-small">{formatMoneyShort(x.amount, b.currency)}</T>
            </View>
          ))}
          <T className="pt-s2 text-caption text-text2">{`${all.length > 4 ? `${all.length - 4} more after these. ` : ""}What your budget holds back is already out of today's amount.`}</T>
        </>}
      </Loaded>
    </Card>
  );
}

/** Money received this month, not the salary in the budget. */
function Income({ b }: { b: BudgetData }) {
  const transactions = useTransactions(b.today.slice(0, 7));
  const income = transactions.data?.filter((t) => t.type === "income" && t.reviewStatus === "approved");
  const main = income && [...income].sort((x, y) => y.amount - x.amount)[0];
  const day = Math.min(b.settings.salaryDay ?? 1, daysInMonth(b.today));
  const note = !income ? (transactions.error ? "Couldn't load" : "Loading…") : main ? `${main.title}, ${shortDate(main.localDate)}` : `Nothing yet · salary day is the ${nth(day)}`;
  return <Tile label="Income this month" value={income ? formatMoneyShort(income.reduce((sum, t) => sum + t.amount, 0), b.currency) : "—"} note={note} />;
}

/** This month's entries together with their categories. */
function useMonth(b: BudgetData) {
  const transactions = useTransactions(b.today.slice(0, 7));
  const categories = useCategories();
  return { data: transactions.data && categories.data ? { list: transactions.data, cats: categories.data } : undefined, error: transactions.error ?? categories.error, refetch: () => Promise.all([transactions.refetch(), categories.refetch()]) };
}

const Tile = ({ label, value, note }: { label: string; value: string; note: string }) => (
  <View accessible className="min-w-[140px] flex-1 rounded-lg border border-border bg-surface1/80 p-s4">
    <T className="text-small text-text2">{label}</T>
    <T font="number" className="text-h3 text-text">{value}</T>
    <T numberOfLines={2} className="text-caption text-text2">{note}</T>
  </View>
);

function Spending({ b }: { b: BudgetData }) {
  const month = b.today.slice(0, 7);
  const color = useCategoryColor();
  const query = useMonth(b);
  return (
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
                {r.limit !== null && r.limit > 0 && r.amount / r.limit >= 0.85 && <T className="text-caption text-warning">{`${percentOf(r.amount, r.limit)}% of ${formatMoneyShort(r.limit, b.currency)}, ${r.amount > r.limit ? "over limit" : "near limit"}`}</T>}
              </View>
            ));
          }}
        </Loaded>
      </Card>
  );
}

function Recent({ b, onSeeAll }: { b: BudgetData; onSeeAll: () => void }) {
  const query = useMonth(b);
  return (
      <Card>
        <View className="min-h-[44px] flex-row items-center justify-between">
          <T font="semibold" accessibilityRole="header">Recent</T>
          <Pressable accessibilityRole="button" hitSlop={12} onPress={onSeeAll}><T font="semibold" className="text-small text-primary">All transactions</T></Pressable>
        </View>
        <Loaded query={query} what="your transactions">
          {({ list, cats }) => list.length === 0 ? <T className="text-small text-text2">Nothing logged this month yet.</T> : list.filter((t) => t.reviewStatus !== "rejected").slice(0, 5).map((t) => (
            <TransactionRow key={t.id} t={t} category={cats.find((c) => c.id === t.categoryId)} currency={b.currency} timeZone={b.timezone} when={t.localDate === b.today ? undefined : dayTitle(t.localDate, b.today).split(" · ")[0]} />
          ))}
        </Loaded>
      </Card>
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
