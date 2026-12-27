import { useState } from "react";
import { useCategories, useDeleteTransaction, useRestoreTransaction, useTransactions, useWaiting, type BudgetData, type Transaction } from "@financetask/api";
import { clock, dayTitle, errorText, formatMoney, fromMinor, groupByDay, paymentLabel, toCsv, monthName, monthTitle, shiftMonth } from "@financetask/core";
import { FlatList, Pressable, ScrollView, View } from "react-native";
import { isWaiting, putAside, takeBack } from "../lib/offline";
import { LeftToday } from "../ui/LeftToday";
import { Swipe } from "../ui/Swipe";
import { Sheet } from "../ui/Sheet";
import { Button, Card, Choice, Field, Icon, IconButton, Loaded, T } from "../ui/kit";
import { useColor } from "../ui/theme";
import { CategoriesPart } from "../ui/CategoriesPart";
import { YearPart } from "../ui/YearPart";
import { ShareButtons } from "../ui/ShareButtons";
import { shareCsv } from "../lib/share";
import { InsightsPart } from "../ui/InsightsPart";
import { RepeatsPart } from "../ui/RepeatsPart";
import { ReviewPart } from "../ui/ReviewPart";
import { UndoBar, useUndoBar } from "../ui/UndoBar";
import { TransactionRow } from "../ui/TransactionRow";
import { TransactionSheet } from "../ui/TransactionSheet";

const SOURCES = { manual: "Added by hand", shared_sms: "Shared SMS", recurring: "Repeats", ai: "AI" } as const;

type Part = "list" | "review" | "categories" | "insights" | "repeats";
/** `first`: where the + button or a search sent you. */
export function MoneyScreen({ b, first }: { b: BudgetData; first?: { part?: Part; open?: Transaction; shared?: string; /** "none" is what has no category. */ category?: string } }) {
  const thisMonth = b.today.slice(0, 7);
  const [month, setMonth] = useState(first?.open?.localDate.slice(0, 7) ?? thisMonth);
  const list = useTransactions(month);
  const categories = useCategories();
  const remove = useDeleteTransaction();
  const restore = useRestoreTransaction();
  const [editing, setEditing] = useState<Transaction | null>(first?.open ?? null);
  const [yearly, setYearly] = useState(false);
  const [search, setSearch] = useState("");
  const [type, setType] = useState<"all" | Transaction["type"]>("all");
  const [part, setPart] = useState<Part>(first?.part ?? "list");
  const [more, setMore] = useState(false);
  const [finding, setFinding] = useState(false);
  const color = useColor();
  const [category, setCategory] = useState(first?.category ?? "");
  const [source, setSource] = useState<"" | Transaction["source"]>("");
  /** What the list is narrowed to. Each is shown, and goes away with a tap. */
  const chosen = [
    ...(type !== "all" ? [{ name: type === "expense" ? "Expenses" : "Income", clear: () => setType("all") }] : []),
    ...(category ? [{ name: category === "none" ? "No category" : categories.data?.find((c) => c.id === category)?.name ?? "Category", clear: () => setCategory("") }] : []),
    ...(source ? [{ name: SOURCES[source], clear: () => setSource("") }] : []),
  ];
  const waiting = useWaiting().data?.length ?? 0;
  const undo = useUndoBar();

  const text = search.trim().toLowerCase();
  const matches = (t: Transaction) => t.reviewStatus !== "rejected" && (type === "all" || t.type === type) && (!category || (t.categoryId ?? "none") === category) && (!source || t.source === source) && (!text || `${t.title} ${t.notes ?? ""}`.toLowerCase().includes(text));

  const onDelete = (t: Transaction) => {
    setEditing(null);
    const was = isWaiting(t.id) ? takeBack(t.id) : undefined;
    if (was) return undo.offer(`Deleted “${t.title}”`, async () => putAside(was));
    remove.mutate({ id: t.id, month: t.localDate.slice(0, 7) }, { onSuccess: () => undo.offer(`Deleted “${t.title}”`, () => restore.mutateAsync(t.id)) });
  };

  return (
    <View className="flex-1">
      <View className="gap-s3 p-s4 pb-s2">
        <View className="flex-row items-center justify-between gap-s2">
          <T font="display" accessibilityRole="header" className="text-h2 text-text">Money</T>
          <LeftToday b={b} />
        </View>
        <Choice line options={[{ value: "list", label: "Transactions" }, { value: "review", label: waiting ? `Review · ${waiting}` : "Review" }, { value: "categories", label: "Categories" }, { value: "insights", label: "Analytics" }, { value: "repeats", label: "Repeats" }]} value={part} onChange={setPart} />
        {part === "insights" && <Choice options={[{ value: "month", label: "Month" }, { value: "year", label: "Year" }]} value={yearly ? "year" : "month"} onChange={(v) => setYearly(v === "year")} />}
        {part !== "review" && part !== "repeats" && !(part === "insights" && yearly) && <>
        <View className="flex-row items-center gap-s2">
        <View className="min-w-0 flex-1 flex-row items-center justify-between rounded-full border border-border bg-surface1/80">
          <IconButton icon="back" label="Previous month" onPress={() => setMonth(shiftMonth(month, -1))} />
          <T font="semibold" accessibilityLiveRegion="polite">{monthTitle(month)}</T>
          <IconButton icon="next" label="Next month" disabled={month >= thisMonth} onPress={() => setMonth(shiftMonth(month, 1))} />
        </View>
        {part === "list" && <>
          <View className={`rounded-full border ${finding ? "border-primary bg-primary/15" : "border-border bg-surface1/80"}`}><IconButton icon="search" label={finding ? "Close search" : "Search this month"} onPress={() => { setFinding(!finding); setSearch(""); }} /></View>
          <View className={`rounded-full border ${chosen.length ? "border-primary bg-primary/15" : "border-border bg-surface1/80"}`}><IconButton icon="filter" label={chosen.length ? `Filters, ${chosen.length} on` : "Filters"} onPress={() => setMore(true)} /></View>
        </>}
        </View>
        {month < thisMonth && (
          <View className="flex-row items-center rounded-lg border border-borderStrong bg-surface2 pl-s4">
            <T className="flex-1 text-small text-text2">{`Looking back at ${monthName(month)}. + adds to today, not here.`}</T>
            <Button kind="text" label={`Back to ${monthName(thisMonth)}`} onPress={() => setMonth(thisMonth)} />
          </View>
        )}
        {part === "list" && <>
        {finding && <Field label="Search this month" bare autoFocus placeholder="Title or note" autoCorrect={false} value={search} onChangeText={setSearch} />}
        {chosen.length > 0 && (
          <View className="flex-row flex-wrap gap-s2">
            {chosen.map((c) => (
              <Pressable key={c.name} accessibilityRole="button" accessibilityLabel={`Remove filter ${c.name}`} onPress={c.clear} hitSlop={6} className="min-h-[36px] flex-row items-center gap-s2 rounded-full border border-primary bg-primary/15 px-s3">
                <T font="semibold" className="text-small">{c.name}</T><Icon name="close" size={14} color={color("text2")} />
              </Pressable>
            ))}
          </View>
        )}
        </>}
        </>}
        {remove.isError && <T accessibilityRole="alert" className="text-small text-danger">{`Couldn't delete it. ${errorText(remove.error, "Try again.")}`}</T>}
      </View>
      {part === "insights" ? <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 150 }}>{yearly ? <YearPart b={b} /> : <InsightsPart key={month} b={b} month={month} />}</ScrollView> : part === "categories" ? <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 150 }}><CategoriesPart b={b} month={month} /></ScrollView> : part === "repeats" ? <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 150 }}><RepeatsPart b={b} onUndo={undo.offer} /></ScrollView> : part === "review" ? <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, paddingBottom: 150 }}><ReviewPart shared={first?.shared} b={b} onUndo={undo.offer} /></ScrollView> : <Loaded query={list} what="your transactions">
        {(data) => (
          <FlatList
            data={groupByDay(data.filter(matches))}
            keyExtractor={(d) => d.date}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{ padding: 16, paddingBottom: 130, gap: 12 }}
            ListFooterComponent={data.some(matches) ? <ShareButtons csv={() => shareCsv(`financetask-${month}`, toCsv(data.filter(matches).map((t) => ({
              date: t.localDate, time: clock(t.occurredAt, b.timezone), type: t.type, title: t.title, category: categories.data?.find((c) => c.id === t.categoryId)?.name ?? "", amount: fromMinor(t.amount),
              currency: b.currency, paid_with: paymentLabel(t.paymentMethod) ?? "", source: SOURCES[t.source], notes: t.notes ?? "",
            }))))} /> : null}
            ListEmptyComponent={<T className="py-s6 text-center text-text2">{text || chosen.length ? `Nothing in ${monthTitle(month)} matches.` : `Nothing in ${monthTitle(month)} yet. Tap + to add one.`}</T>}
            renderItem={({ item: d }) => (
              <Card className="py-s3">
                <View className="min-h-[36px] flex-row items-center justify-between">
                  <T font="semibold" accessibilityRole="header" className="text-small text-text">{dayTitle(d.date, b.today)}</T>
                  <T font="numberLight" className="text-small text-text2">{`${d.total > 0 ? "+" : d.total < 0 ? "−" : ""}${formatMoney(Math.abs(d.total), b.currency)}`}</T>
                </View>
                {d.items.map((t) => <Swipe key={t.id} to="left" label="Delete" tone="bg-danger/25" onSwipe={() => onDelete(t)}><TransactionRow t={t} category={categories.data?.find((c) => c.id === t.categoryId)} currency={b.currency} timeZone={b.timezone} onPress={() => (t.reviewStatus === "pending" ? setPart("review") : setEditing(t))} /></Swipe>)}
              </Card>
            )}
          />
        )}
      </Loaded>}
      <UndoBar undo={undo} />
      {more && (
        <Sheet title="Filters" onClose={() => setMore(false)}>
          <T font="medium" className="text-small text-text2">Show</T>
          <Choice options={[{ value: "all", label: "All" }, { value: "expense", label: "Expenses" }, { value: "income", label: "Income" }]} value={type} onChange={setType} />
          <T font="medium" className="text-small text-text2">Category</T>
          <Choice options={[{ value: "", label: "Any category" }, ...(categories.data ?? []).map((c) => ({ value: c.id, label: c.name })), { value: "none", label: "No category" }]} value={category} onChange={setCategory} />
          <T font="medium" className="text-small text-text2">Source</T>
          <Choice options={[{ value: "" as const, label: "Any source" }, ...(Object.keys(SOURCES) as (keyof typeof SOURCES)[]).map((value) => ({ value, label: SOURCES[value] }))]} value={source} onChange={setSource} />
          <Button label="Show results" onPress={() => setMore(false)} />
          {chosen.length > 0 && <Button kind="text" label="Clear filters" onPress={() => { for (const c of chosen) c.clear(); }} />}
        </Sheet>
      )}
      {editing && <TransactionSheet key={editing.id} editing={editing} b={b} onClose={() => setEditing(null)} onDelete={onDelete} />}
    </View>
  );
}
