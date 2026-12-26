import { useState } from "react";
import { useCategories, useDeleteTransaction, useRestoreTransaction, useTransactions, useWaiting, type BudgetData, type Transaction } from "@financetask/api";
import { dayTitle, errorText, formatMoney, groupByDay, monthTitle, shiftMonth } from "@financetask/core";
import { FlatList, ScrollView, View } from "react-native";
import { isWaiting, putAside, takeBack } from "../lib/offline";
import { Card, Choice, Field, IconButton, Loaded, T } from "../ui/kit";
import { CategoriesPart } from "../ui/CategoriesPart";
import { InsightsPart } from "../ui/InsightsPart";
import { ReviewPart } from "../ui/ReviewPart";
import { UndoBar, useUndoBar } from "../ui/UndoBar";
import { TransactionRow } from "../ui/TransactionRow";
import { TransactionSheet } from "../ui/TransactionSheet";

export function MoneyScreen({ b }: { b: BudgetData }) {
  const thisMonth = b.today.slice(0, 7);
  const [month, setMonth] = useState(thisMonth);
  const list = useTransactions(month);
  const categories = useCategories();
  const remove = useDeleteTransaction();
  const restore = useRestoreTransaction();
  const [editing, setEditing] = useState<Transaction | null>(null);
  const [search, setSearch] = useState("");
  const [type, setType] = useState<"all" | Transaction["type"]>("all");
  const [part, setPart] = useState<"list" | "review" | "categories" | "insights">("list");
  const waiting = useWaiting().data?.length ?? 0;
  const undo = useUndoBar();


  const text = search.trim().toLowerCase();
  const matches = (t: Transaction) => t.reviewStatus !== "rejected" && (type === "all" || t.type === type) && (!text || `${t.title} ${t.notes ?? ""}`.toLowerCase().includes(text));

  const onDelete = (t: Transaction) => {
    setEditing(null);
    const was = isWaiting(t.id) ? takeBack(t.id) : undefined;
    if (was) return undo.offer(`Deleted “${t.title}”`, async () => putAside(was));
    remove.mutate({ id: t.id, month: t.localDate.slice(0, 7) }, { onSuccess: () => undo.offer(`Deleted “${t.title}”`, () => restore.mutateAsync(t.id)) });
  };

  return (
    <View className="flex-1">
      <View className="gap-s3 p-s4 pb-s2">
        <View>
          <T className="text-small text-text2">{`${formatMoney(Math.max(0, b.remainingToday), b.currency)} left today`}</T>
          <T font="display" accessibilityRole="header" className="text-h2 text-text">Money</T>
        </View>
        <Choice options={[{ value: "list", label: "Transactions" }, { value: "review", label: waiting ? `Review · ${waiting}` : "Review" }, { value: "categories", label: "Categories" }, { value: "insights", label: "Analytics" }]} value={part} onChange={setPart} />
        {part !== "review" && <>
        <View className="flex-row items-center justify-between rounded-full border border-border bg-surface1/80">
          <IconButton icon="back" label="Previous month" onPress={() => setMonth(shiftMonth(month, -1))} />
          <T font="semibold" accessibilityLiveRegion="polite">{monthTitle(month)}</T>
          <IconButton icon="next" label="Next month" disabled={month >= thisMonth} onPress={() => setMonth(shiftMonth(month, 1))} />
        </View>
        {part === "list" && <>
        <Field label="Search this month" placeholder="Title or note" autoCorrect={false} value={search} onChangeText={setSearch} />
        <Choice options={[{ value: "all", label: "All" }, { value: "expense", label: "Expenses" }, { value: "income", label: "Income" }]} value={type} onChange={setType} />
        </>}
        </>}
        {remove.isError && <T accessibilityRole="alert" className="text-small text-danger">{`Couldn't delete it. ${errorText(remove.error, "Try again.")}`}</T>}
      </View>
      {part === "insights" ? <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 150 }}><InsightsPart key={month} b={b} month={month} /></ScrollView> : part === "categories" ? <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 150 }}><CategoriesPart b={b} month={month} /></ScrollView> : part === "review" ? <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, paddingBottom: 150 }}><ReviewPart b={b} onUndo={undo.offer} /></ScrollView> : <Loaded query={list} what="your transactions">
        {(data) => (
          <FlatList
            data={groupByDay(data.filter(matches))}
            keyExtractor={(d) => d.date}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{ padding: 16, paddingBottom: 130, gap: 12 }}
            ListEmptyComponent={<T className="py-s6 text-center text-text2">{text || type !== "all" ? `Nothing in ${monthTitle(month)} matches.` : `Nothing in ${monthTitle(month)} yet. Tap + to add one.`}</T>}
            renderItem={({ item: d }) => (
              <Card className="py-s3">
                <View className="min-h-[36px] flex-row items-center justify-between">
                  <T font="semibold" accessibilityRole="header" className="text-small text-text">{dayTitle(d.date, b.today)}</T>
                  <T font="numberLight" className="text-small text-text2">{`${d.total > 0 ? "+" : d.total < 0 ? "−" : ""}${formatMoney(Math.abs(d.total), b.currency)}`}</T>
                </View>
                {d.items.map((t) => <TransactionRow key={t.id} t={t} category={categories.data?.find((c) => c.id === t.categoryId)} currency={b.currency} timeZone={b.timezone} onPress={() => (t.reviewStatus === "pending" ? setPart("review") : setEditing(t))} />)}
              </Card>
            )}
          />
        )}
      </Loaded>}
      <UndoBar undo={undo} />
      {editing && <TransactionSheet key={editing.id} editing={editing} b={b} onClose={() => setEditing(null)} onDelete={onDelete} />}
    </View>
  );
}
