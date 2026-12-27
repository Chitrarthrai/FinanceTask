import { useCategories, useSearchTransactions, type BudgetData, type Transaction } from "@financetask/api";
import { almostQuickAdd, formatMoney, nearDate, parseQuickAdd, quickTask } from "@financetask/core";
import { useEffect, useState } from "react";
import { Pressable } from "react-native";
import { Field, Loaded, T } from "./kit";
import { Sheet } from "./Sheet";
import { TransactionRow } from "./TransactionRow";

export const PLACES = [["home", "Home"], ["money", "Transactions"], ["review", "Review"], ["categories", "Categories"], ["insights", "Analytics and reports"], ["repeats", "Repeats"], ["tasks", "Tasks"], ["board", "Task board"], ["calendar", "Calendar"], ["notes", "Notes"], ["settings", "Settings"]] as const;
export type Place = (typeof PLACES)[number][0];

/** Type to add, to go somewhere, or to find an entry from any month. Nothing is saved from here: it opens the form. */
export function CommandSheet({ b, onPlace, onExpense, onTask, onOpen, onAsk, onClose }: { onAsk?: (text: string) => void; b: BudgetData; onPlace: (p: Place) => void; onExpense: (d: { amount: number; title: string; date?: string }) => void; onTask: (title: string) => void; onOpen: (t: Transaction) => void; onClose: () => void }) {
  const [text, setText] = useState("");
  const [asked, setAsked] = useState("");
  const q = text.trim(), small = q.toLowerCase();
  useEffect(() => { const timer = setTimeout(() => setAsked(q), 300); return () => clearTimeout(timer); }, [q]);
  const draft = parseQuickAdd(q, b.today), task = quickTask(q);
  const places = PLACES.filter(([, name]) => !q || name.toLowerCase().includes(small));
  const searching = asked.length >= 2 && !draft && !task;
  const found = useSearchTransactions(searching ? { text: asked } : null);
  const categories = useCategories().data;
  const Go = ({ label, detail, onPress }: { label: string; detail?: string; onPress: () => void }) => (
    <Pressable accessibilityRole="button" onPress={onPress} className="min-h-[48px] justify-center rounded-md border border-border px-s4 py-s2 active:bg-primary/15">
      <T font="medium" className="text-small">{label}</T>{detail && <T className="text-caption text-text2">{detail}</T>}
    </Pressable>
  );
  return (
    <Sheet title="Search or add" onClose={onClose}>
      <Field label="What are you looking for?" autoFocus autoCorrect={false} placeholder="spent 250 on tea" value={text} onChangeText={setText} />
      {draft && <Go label={`Add ${formatMoney(draft.amount, b.currency)} · ${draft.title}`} detail={`An expense${draft.date ? ` on ${nearDate(draft.date, b.today)}` : " today"}. You can change it before it is saved.`} onPress={() => onExpense(draft)} />}
      {almostQuickAdd(q) && <T className="text-small text-text2">Say what it was too, like “spent 250 on tea”.</T>}
      {task && <Go label={`New task · ${task}`} onPress={() => onTask(task)} />}
      {onAsk && q && !draft && !task && <Go label={`Ask the assistant “${q}”`} detail="Nothing is sent yet" onPress={() => onAsk(q)} />}
      {places.map(([p, name]) => <Go key={p} label={name} onPress={() => onPlace(p)} />)}
      {searching && (
        <Loaded query={found} what="matching transactions">
          {(list) => list.length === 0
            ? places.length === 0 ? <T className="text-small text-text2">{`Nothing found for “${asked}”. Try a shop, an amount, or “task: call the bank”.`}</T> : null
            : <>{list.slice(0, 20).map((t) => <TransactionRow key={t.id} t={t} category={categories?.find((c) => c.id === t.categoryId)} currency={b.currency} timeZone={b.timezone} when={nearDate(t.localDate, b.today)} onPress={() => onOpen(t)} />)}{list.length > 20 && <T className="text-caption text-text2">{`And ${list.length - 20} more. Type more to narrow it down.`}</T>}</>}
        </Loaded>
      )}
    </Sheet>
  );
}
