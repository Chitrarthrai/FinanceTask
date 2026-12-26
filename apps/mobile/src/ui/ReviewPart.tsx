import { useCategories, useDecide, usePayees, useTransactions, useUndecide, useWaiting, type BudgetData, type Waiting } from "@financetask/api";
import { errorText, fromLocalDateTime, isUpiId, methodIn, parseBankSms, tidyMerchant, toLocalDate, type TransactionInput } from "@financetask/core";
import { useState } from "react";
import { View } from "react-native";
import { saveOrWait } from "../lib/offline";
import { newId } from "../lib/id";
import { Button, Card, Field, Loaded, T } from "./kit";
import { TransactionRow } from "./TransactionRow";
import { TransactionSheet, type ReviewStart } from "./TransactionSheet";

type Item = { waiting: Waiting | null; upiId: string | null; start: ReviewStart };
const upi = (name: string | null | undefined) => (name && isUpiId(name) ? name.toLowerCase() : null);

/** What waits to be approved, and pasting a bank SMS. Nothing counts until it is approved. */
export function ReviewPart({ b, onUndo, shared }: { /** A message shared from another app. */ shared?: string; b: BudgetData; onUndo: (text: string, run: () => Promise<unknown>) => void }) {
  const waiting = useWaiting();
  const categories = useCategories();
  const payees = usePayees();
  const past = useTransactions(b.today.slice(0, 7)).data ?? [];
  const decide = useDecide();
  const undecide = useUndecide();
  const [text, setText] = useState(shared ?? "");
  const [open, setOpen] = useState<Item | null>(null);
  const [error, setError] = useState<string | null>(null);

  const show = (item: Item) => { decide.reset(); setError(null); setOpen(item); };
  const read = () => {
    const message = text.trim();
    if (!message) return setError("Paste the message first.");
    const now = new Date(), today = toLocalDate(now, b.timezone), p = parseBankSms(message, today);
    const upiId = upi(p?.merchant), known = payees.data?.find((x) => x.upiId === upiId);
    const date = p?.occurredOn && p.occurredOn <= today ? p.occurredOn : today;
    show({ waiting: null, upiId, start: {
      id: newId(), message, unread: !p, type: p?.type ?? "expense", amount: p?.amount ?? null,
      title: known?.name ?? (p?.merchant && !upiId ? tidyMerchant(p.merchant, past.map((t) => t.title)) : ""),
      categoryId: known?.categoryId ?? null, paymentMethod: methodIn(message), notes: null,
      occurredAt: date === today ? now.toISOString() : fromLocalDateTime(date, "12:00", b.timezone),
    } });
  };
  const review = (w: Waiting) => show({ waiting: w, upiId: upi(w.rawText ? parseBankSms(w.rawText)?.merchant : null), start: { ...w, title: isUpiId(w.title) ? "" : w.title, message: w.rawText, unread: false } });

  const approve = async (item: Item, input: TransactionInput) => {
    const known = payees.data?.find((p) => p.upiId === item.upiId);
    const payee = item.upiId && payees.data && (known?.name !== input.title.trim() || known.categoryId !== input.categoryId) ? { upiId: item.upiId, name: input.title, categoryId: input.categoryId } : undefined;
    const w = item.waiting;
    if (w) await decide.mutateAsync({ waiting: w, input, payee });
    else await saveOrWait({ kind: "transaction", id: item.start.id, input, source: "shared_sms" }, () => decide.mutateAsync({ waiting: null, input: { ...input, id: item.start.id }, payee }));
    if (w) onUndo(`Added “${input.title.trim()}”`, () => undecide.mutateAsync(w));
    else setText("");
  };
  const reject = async (item: Item) => {
    const w = item.waiting;
    if (!w) return setText("");
    await decide.mutateAsync({ waiting: w, input: null });
    onUndo(`Rejected “${w.title}”`, () => undecide.mutateAsync(w));
  };

  return (
    <View className="gap-s3">
      <Card className="gap-s2">
        <T font="semibold" accessibilityRole="header">Waiting for you</T>
        <Loaded query={waiting} what="what is waiting">
          {(list) => list.length === 0 ? <T className="text-small text-text2">Nothing to review.</T> : list.map((w) => (
            <TransactionRow key={w.id} t={w} category={categories.data?.find((c) => c.id === w.categoryId)} currency={b.currency} timeZone={b.timezone} onPress={() => review(w)} />
          ))}
        </Loaded>
      </Card>
      <Card className="gap-s3">
        <Field label="Paste a bank SMS" multiline maxLength={1000} placeholder="Rs 450.00 debited from a/c **1234 to SWIGGY on 03-Dec" value={text} onChangeText={(t) => { setText(t); setError(null); }} error={error} />
        <Button kind="outline" label="Read it" onPress={read} />
        <T className="text-caption text-text2">Read on this phone. Only the fields you approve are saved, never the SMS.</T>
      </Card>
      {open && <TransactionSheet key={open.start.id} b={b} review={{ start: open.start, waiting: open.waiting !== null, approve: (input) => approve(open, input), reject: () => reject(open), error: decide.error && errorText(decide.error, "Check your connection and try again.") }} onClose={() => setOpen(null)} />}
    </View>
  );
}
